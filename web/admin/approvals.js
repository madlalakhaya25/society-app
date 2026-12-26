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
import { esc, R } from './format.js';
import { S, $ } from './state.js';
import { view, back, loading, run, toast, twoStep } from './shell.js';
import { sendInBatches, summaryText, afterStopText } from './apbatch.js';
import { acceptWarn, stuckNote, warnedOf, bulkWarnText, overrideAsk, stuckOf, skipNote, DROP_WHY, dropProblem, dropRows, dropAsk, mineOf, UNACCEPT_STEP } from './apwarn.js';
import { askText } from './todoitems.js';
import { OVERRIDE_MIN, OVERRIDE_TICK, overrideProblem } from './propwait.js';

const CHIPS = [['wrong', 'Wrong record'], ['fixed', 'Already fixed'], ['unsure', 'Not sure']];
/** Where a row's own page is, to do it by hand or see more. */
const PAGE = { prop: ['proposals', "Claude's proposals"], tus: ['fixmoney', 'Fix the money'], tuw: ['todo', 'To do'], tie: ['bankgap', 'Bank vs app'], rep: ['fixmoney', 'Fix the money'], undo: ['fixmoney', 'Fix the money'], fix: ['todo', 'To do'], flag: ['fixmoney', 'Fix the money'], ask: ['fixmoney', 'Fix the money'] };
const ticked = new Set();
const opened = new Set();
/** Rows done in this visit (2.88.2): they say Done until the inbox is read again. */
const doneNow = new Set();
/** 2.88.3: the evidence shown on rows in this visit (key => { lines, facts }), and why a row's could not be. */
const shown = new Map(), notShown = new Map();
let last = null;

export function approvalsView() {
  view(`<section>${back('todo', 'To do')}<h1>Approvals</h1><div id="ap">${loading()}</div></section>`);
  S.cur = 'inbox';
  ticked.clear(); opened.clear(); doneNow.clear(); shown.clear(); notShown.clear();
  load();
}

/** Reads the inbox and paints it. True when it was read (2.88.3: after a failed call, what it says is only trusted when it was). */
async function load() {
  const box = $('ap'); if (!box) return false;
  let o;
  try { o = await run('adminApprovals', {}, false); } catch (e) { box.innerHTML = `<p class="msg err">${esc(e.message)}</p>`; return false; }
  last = o || {};
  for (const r of last.rows || []) if (r.opened) opened.add(r.key);
  if ($('ap')) paint(last);
  return true;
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
/** One row's evidence on the row (or why it could not show). */
function paintInline(key) {
  const el = $(`ape-${key.replace(':', '_')}`), btn = document.querySelector(`[data-apopen="${CSS.escape(key)}"]`);
  if (!el) return;
  const ev = shown.get(key);
  if (ev) {
    el.innerHTML = inlineHtml(ev); el.hidden = false;
    if (btn) { btn.textContent = 'Shown below ✓'; btn.setAttribute('aria-expanded', 'true'); }
  } else if (notShown.has(key)) { el.innerHTML = `<p class="muted">${esc(notShown.get(key))}</p>`; el.hidden = false; }
}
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

const groupKey = (r) => (r.group === 'prop' ? `prop:${r.kind}` : r.group);
const STEP = { accept: 'Accept', confirm: 'Confirm', dismiss: 'Look and dismiss' };
/** 2.88.2: a row this admin can tick (the server's rowState: '' when step A was theirs, or they may not take the next step). */
const tickable = (r) => !!r.tick && !doneNow.has(r.key);
/** "Tick all" and "Accept all" take only rows that can go now (not one refused last time, which can still be ticked by itself). */
const goesNow = (r) => tickable(r) && !r.skipAll;
const chipHtml = (r) => {
  if (doneNow.has(r.key)) return `<span class="apchip done">${esc('Done')}</span>`;
  if (!r.chip) return '';
  return `<span class="apchip${['yours', 'waiting'].includes(r.state) ? ' wait' : ''}">${esc(r.chip)}</span>`;
};

/**
 * One line (the bank rows' look, Bank vs app): the tick, what it is with its BP and P numbers on the left and the rands on the right,
 * why, then what this admin may do next or why not, and Open (shows the slip and the bank line here).
 */
function rowHtml(r) {
  const isOpen = opened.has(r.key);
  // 2.85.2: a super admin who may confirm one of Claude's proposals as the admin it works for can do it on its own card, one at a time;
  // 2.88.6: or tick it here with others (Confirm asks once for the reason).
  const over = r.mayOverride ? '<button class="link inl" type="button" data-go="proposals">Confirm on its card</button>' : '';
  // 2.88.2: what this admin can do now, or why not (the server's words), or why it was not done the last time.
  const can = r.state === 'accept' || r.state === 'confirm' || r.state === 'look' || r.state === 'refused';
  const step = doneNow.has(r.key) ? '' : r.stuck ? 'Tick it to turn it down (Accept and Confirm leave it out).' : r.tick === 'unaccept' ? UNACCEPT_STEP : r.state === 'refused' ? `Not done the last time you tried: ${r.whyNot}` : can ? `${STEP[r.next] || ''}${r.next === 'confirm' && !isOpen ? '. Open it first.' : ''}`
    : r.state === 'blocked' ? `You cannot accept it: ${r.whyNot}` : r.state === 'waiting' && r.whyNot ? r.whyNot : '';
  const tick = tickable(r) ? `<label class="bgtick"><input type="checkbox" data-aptick="${esc(r.key)}" aria-label="Tick ${esc(r.no || r.key)}"${ticked.has(r.key) ? ' checked' : ''}></label>` : '<span class="bgtick" aria-hidden="true"></span>';
  const dismiss = r.dismiss && !doneNow.has(r.key) ? `<button class="link inl" type="button" data-apdismiss="${esc(r.key)}">Dismiss</button>` : '';
  // 2.88.5: who could still confirm it (a number from the server, never who).
  const warn = doneNow.has(r.key) ? null : acceptWarn(r), stuck = doneNow.has(r.key) ? '' : stuckNote(r);
  return `<div class="bgrow mrow" data-aprow="${esc(r.key)}">${tick}
    <div class="mbody"><p class="mhead"><span>${esc(r.what)}</span>${r.amount ? `<b class="amt">${esc(R(r.amount))}</b>` : ''}</p>
    ${r.why ? `<p class="mwhy">Why: ${esc(r.why)}</p>` : ''}
    <p class="apst">${chipHtml(r)}</p>
    ${step ? `<p class="${r.state === 'refused' && !r.calm ? 'msg err' : 'muted'} mdesc">${esc(step)}</p>` : ''}
    ${warn ? `<p class="msg ${warn.level === 'err' ? 'err' : 'warn'} dbl apwarn">${esc(warn.text)}</p>` : ''}${stuck ? `<p class="muted mdesc apstuck">${esc(stuck)}</p>` : ''}
    <div class="mcact mlinks"><button class="link inl" type="button" data-apopen="${esc(r.key)}" aria-expanded="false">${isOpen ? 'Opened ✓' : 'Open'}</button>${over}${dismiss}</div>
    <div class="apev" id="ape-${esc(r.key.replace(':', '_'))}" hidden></div></div></div>`;
}

function groupHtml(g, rows) {
  const mine = rows.filter((r) => groupKey(r) === g.key);
  // 2.88.2: "N to accept · N waiting for a second admin" (accepted ones wait for a different admin, whoever looks).
  const counts = [g.toAccept ? `${g.toAccept} to accept` : '', g.toConfirm ? `${g.toConfirm} ${mine.some((r) => r.alone) ? 'accepted, waiting to be confirmed' : 'waiting for a second admin'}` : '', g.toDismiss ? `${g.toDismiss} to look at` : ''].filter(Boolean).join(' · ');
  const page = PAGE[mine[0] ? mine[0].group : ''] || null;
  // At 320 px: the summary is the short group name and its count only; what waits, the tools and the rows are in a card under it.
  const n = mine.filter((r) => r.state === 'accept' && goesNow(r)).length;
  const all = mine.some(goesNow);
  const show = Math.min(25, inlineWaiting(g.key).length); // 2.88.3: what one tap shows on the rows
  const stuck = stuckOf(mine.filter((r) => tickable(r))).length; // 2.88.6: only by this link, never by Tick all
  const yours = mineOf(mine.filter((r) => tickable(r))).length; // 2.88.9: the ones this admin accepted, to take back
  const drops = dropRows(mine.filter((r) => !doneNow.has(r.key))).length; // 2.88.8: repairs that cannot go ahead, one reason for all
  return `<details class="acc grp" open data-apgroup="${esc(g.key)}"><summary><span>${esc(g.label)} <small class="muted">${g.n}</small></span></summary>
    <div class="card"><p class="muted">${esc(counts)}</p>
    <div class="mlinks">${all ? `<button class="link inl" type="button" data-aptickall="${esc(g.key)}">Tick all</button>` : ''}
    ${n ? `<button class="link inl" type="button" data-apacceptkind="${esc(g.key)}">Accept all ${n}</button>` : ''}
    ${show ? `<button class="link inl" type="button" data-apshow="${esc(g.key)}">Show these on the rows (${show})</button>` : ''}
    ${stuck ? `<button class="link inl" type="button" data-aptickstuck="${esc(g.key)}">Tick the stuck ones (${stuck})</button>` : ''}
    ${yours ? `<button class="link inl" type="button" data-aptickmine="${esc(g.key)}">Tick the ones you accepted (${yours})</button>` : ''}
    ${drops > 1 ? `<button class="link inl" type="button" data-apdropall="${esc(g.key)}">Dismiss the ${drops} that cannot go ahead</button>` : ''}</div>
    ${mine.map(rowHtml).join('')}
    ${page ? `<details class="acc"><summary><span>Do it by hand instead</span></summary><div class="mlinks"><button class="link inl" type="button" data-go="${esc(page[0])}">Open ${esc(page[1])}</button></div></details>` : ''}
  </div></details>`;
}

function paint(o) {
  const rows = o.rows || [], groups = o.groups || [], lim = o.limits || {}, c = o.counts || {};
  $('ap').innerHTML = `<p class="muted lead0">Everything Claude left for a person. Claude only suggests. A full admin accepts; ${o.alone ? 'you, or a different full admin, open' : 'a different full admin opens'} it (tap Open: the slip and the bank line show here) and ${o.alone ? 'confirm. "Super admin confirms alone" is on, so you may confirm what you accepted' : 'confirms'}. A proposal that moves no money shows its bank line and slip on its row, so there is nothing to open. Many ticked are sent in batches (${Number(lim.step || 25)} at a time; Confirm ${Number(lim.money || 10)} that change money).</p>
    ${o.proposalsError ? `<p class="msg err">Claude's proposals could not be read: ${esc(o.proposalsError)}</p>` : ''}
    ${rows.length ? `<p><b>${Number(c.n || 0)} waiting</b>${c.toAccept ? ` · ${Number(c.toAccept)} you can accept` : ''}${c.toConfirm ? ` · ${Number(c.toConfirm)} you can confirm` : ''}</p>` : '<p class="msg ok">Nothing waiting. Claude has left nothing for a person.</p>'}
    <div class="card" id="ap-bar"${rows.length ? '' : ' hidden'}>
      <p id="ap-n" class="muted">Nothing ticked.</p>
      <button class="btn" type="button" id="ap-accept">Accept ticked</button>
      <button class="btn" type="button" id="ap-confirm">Confirm ticked</button>
      ${rows.some((r) => r.tick === 'unaccept') ? '<button class="btn alt" type="button" id="ap-unaccept">Take back my accept</button>' : ''}
      <details class="acc"><summary><span>Turn down ticked</span></summary>${CHIPS.map(([k, label]) => `<button class="btn alt sm" type="button" data-apreject="${k}">${label}</button>`).join(' ')}
        <label for="ap-note">Note (optional)</label><input id="ap-note" maxlength="120" autocomplete="off"></details>
    </div>
    ${groups.map((g) => groupHtml(g, rows)).join('')}
    <div id="ap-res"></div>`;
  wire(o);
  for (const k of [...shown.keys(), ...notShown.keys()]) paintInline(k);
  count();
}

/** What is ticked, and whether one tap may send it (the server checks again). */
function count() {
  const el = $('ap-n'); if (!el) return;
  const rows = (last.rows || []).filter((r) => ticked.has(r.key));
  const notOpen = rows.filter((r) => r.tick === 'confirm' && !opened.has(r.key)).length;
  const acc = rows.filter((r) => r.tick === 'accept').length, conf = rows.filter((r) => r.tick === 'confirm').length;
  const down = rows.filter((r) => r.tick === 'reject').length, over = rows.filter((r) => r.tick === 'confirm' && r.over).length;
  const back = rows.filter((r) => r.tick === 'unaccept').length; // 2.88.9
  el.textContent = rows.length ? `${rows.length} ticked${acc ? ` · ${acc} to accept` : ''}${conf ? ` · ${conf} to confirm` : ''}${over ? ` (${over} as the admin Claude works for)` : ''}${down ? ` · ${down} to turn down only` : ''}${back ? ` · ${back} to take your accept back` : ''}${notOpen ? ` · ${notOpen} not opened yet (open before Confirm)` : ''}` : 'Nothing ticked.';
}

/** Show a row's slip and bank line (the server keeps that this admin opened it). */
function evHtml(ev) {
  const slips = (ev.slips || []).map((s) => `<p><a class="btn alt sm" href="${esc(s.url || s.drive)}" target="_blank" rel="noopener">Slip of ${esc(s.payNo)}${s.drive ? ' (Google Drive)' : ''}</a></p>`).join('');
  const lines = (ev.lines || []).map((l) => `<p class="muted">Bank line ${esc(l.d)}: ${esc(R(l.in))} in, balance ${esc(R(l.bal))}. ${esc(l.desc)}</p>`).join('');
  const facts = (ev.facts || []).map(([k, v]) => `<p class="muted">${esc(k)}: ${esc(v)}</p>`).join('');
  return `${slips || '<p class="muted">No slip.</p>'}${lines || '<p class="muted">No saved bank line.</p>'}${facts}`;
}

const failed = (e) => toast(e.message, 'err');
/** Which went through and why the others did not. */
/**
 * 2.88.2 (the owner, 25 Dec 2026: "so many errors"): after a run, one tidy line ("18 accepted · 7 not done") and a fold with each row
 * not done and its plain reason. A reason that is expected and harmless (already done, waiting for a second admin: the server marks it
 * harmless) is neutral; only a real "no" is red. Each row in the list below says its own reason too (the server keeps it on the row).
 */
function said(out, word, stopText = '') {
  const res = (out && out.results) || [], bad = res.filter((x) => !x.ok), good = res.filter((x) => x.ok);
  const step = { accepted: 'accept', confirmed: 'confirm', 'turned down': 'reject', 'taken back': 'unaccept' }[word];
  const real = bad.filter((x) => !x.harmless), already = bad.filter((x) => x.already).length;
  const head = out.stopped ? stopText || summaryText(step, out) : batchWords(word, good.length, bad.length - already, already);
  const row = (x) => `<li><b>${esc(x.key.split(':')[1])}</b>: ${esc(x.error)}</li>`;
  const box = $('ap-res');
  if (box) box.innerHTML = `<div class="card"><p><b>${esc(head)}</b></p>
    ${bad.length ? `<details class="fold"><summary>${esc(`Why ${bad.length} ${bad.length === 1 ? 'was' : 'were'} not done`)}</summary>
      ${real.length ? `<ul class="msg err">${real.map(row).join('')}</ul>` : ''}${bad.length > real.length ? `<ul class="muted">${bad.filter((x) => x.harmless).map(row).join('')}</ul>` : ''}</details>` : ''}
    ${good.length ? `<details class="fold"><summary>${esc(`The ${good.length} ${word}`)}</summary><p class="muted">${esc(good.map((x) => x.key.split(':')[1]).join(', '))}</p></details>` : ''}</div>`;
  toast(head, out.stopped || real.length ? 'err' : 'ok');
}
/** "18 accepted · 2 already done · 5 not done" (the same words as the server's approvals.batchLine). */
const batchWords = (word, good, bad, already = 0) => `${good} ${word}${already ? ` · ${already} already done` : ''}${bad ? ` · ${bad} not done` : ''}`;
/**
 * 2.88.2: sends the rows in batches of the server's limits, one after another, saying how far it is; each row done says Done at once.
 * A batch that does not reach the server (or is refused as a whole) stops it: the page says what was done. Then the inbox is read again.
 */
function send(step, keys, b, extra = {}, { asked = false } = {}) {
  if (!keys.length) return toast('Tick at least one.');
  const word = { accept: 'accepted', confirm: 'confirmed', reject: 'turned down', unaccept: 'taken back' }[step];
  const byKey = new Map((last.rows || []).map((r) => [r.key, r]));
  const rows = keys.map((k) => byKey.get(k) || { key: k, changes: 'money' });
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
          else toast(`Left out ${out.size}. Nothing was accepted.`);
        }
      });
      return;
    }
  }
  // 2.88.6: the batch's id the server answers goes back with the rest (the same reason; the server checks it again each call).
  let ovBatch = '';
  const call = async (batch, text) => {
    const r = await run('adminApprovalsDecide', { step, keys: batch, ...extra, ...(extra.ov ? { ov: { ...extra.ov, ...(ovBatch ? { batch: ovBatch } : {}) } } : {}) }, text);
    if (r && r.batch) ovBatch = r.batch;
    return r;
  };
  const go = async () => {
    const out = await sendInBatches(step, rows, last.limits, call, ({ results }) => {
      for (const x of results || []) if (x && x.ok) { doneNow.add(x.key); ticked.delete(x.key); const el = document.querySelector(`[data-aprow="${CSS.escape(x.key)}"] .apst`); if (el) el.innerHTML = '<span class="apchip done">Done</span>'; }
    });
    ticked.clear(); S.approvals = null; // To do's count is read again
    const fresh = await load(); // the rows done show their new state (also those of a call that failed after saving some)
    doneNow.clear();
    // 2.88.3: a call that failed may have saved some rows before it stopped: say what the inbox shows now, never "0 of 82".
    said(out, word, out.stopped ? afterStopText(step, out, fresh ? (last && last.rows) || [] : null).text : '');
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
  const bad = overrideProblem(why, true); if (bad) return toast(bad, 'err');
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
  const bad = dropProblem(why); if (bad) return toast(bad, 'err');
  send('reject', rows.map((r) => r.key), b, { why: why.trim() }, { asked: true });
}

function wire(o) {
  const box = $('ap');
  box.querySelectorAll('[data-aptick]').forEach((c) => { c.onchange = () => { if (c.checked) ticked.add(c.dataset.aptick); else ticked.delete(c.dataset.aptick); count(); }; });
  box.querySelectorAll('[data-aptickall]').forEach((b) => {
    b.onclick = () => {
      const g = b.dataset.aptickall;
      const keys = (o.rows || []).filter((r) => groupKey(r) === g && goesNow(r)).map((r) => r.key); // 2.88.2: only rows that can go now
      const all = keys.every((k) => ticked.has(k));
      keys.forEach((k) => (all ? ticked.delete(k) : ticked.add(k)));
      box.querySelectorAll('[data-aptick]').forEach((c) => { c.checked = ticked.has(c.dataset.aptick); });
      count();
    };
  });
  box.querySelectorAll('[data-apopen]').forEach((b) => {
    b.onclick = () => {
      const key = b.dataset.apopen, el = $(`ape-${key.replace(':', '_')}`);
      if (!el) return;
      if (!el.hidden) { el.hidden = true; b.setAttribute('aria-expanded', 'false'); return; }
      run('adminApprovalOpen', { key }, 'Opening…').then((ev) => {
        el.innerHTML = evHtml(ev || {}); el.hidden = false; b.setAttribute('aria-expanded', 'true');
        opened.add(key); b.textContent = 'Opened ✓'; count();
      }, (e) => {
        // 2.87.2: nothing was shown, so nothing is kept as opened; the row says why ("Could not load the slip; try again.").
        el.innerHTML = `<p class="msg err" role="alert">${esc(e.message || 'Could not load the slip; try again.')}</p>`; el.hidden = false;
        b.setAttribute('aria-expanded', 'true'); failed(e);
      });
    };
  });
  box.querySelectorAll('[data-apshow]').forEach((b) => { b.onclick = () => showInline(b.dataset.apshow); });
  // 2.88.6: the stuck rows of a group, for Turn down (tapped again: unticked).
  box.querySelectorAll('[data-aptickstuck]').forEach((b) => {
    b.onclick = () => {
      const keys = stuckOf((o.rows || []).filter((r) => groupKey(r) === b.dataset.aptickstuck && tickable(r))).map((r) => r.key);
      const all = keys.every((k) => ticked.has(k));
      keys.forEach((k) => (all ? ticked.delete(k) : ticked.add(k)));
      box.querySelectorAll('[data-aptick]').forEach((c) => { c.checked = ticked.has(c.dataset.aptick); });
      count();
    };
  });
  /** 2.88.6: ticked rows Accept and Confirm leave out (stuck ones: Turn down only), said in a short note. */
  const skipped = () => skipNote([...ticked].filter((k) => (o.rows || []).some((r) => r.key === k && r.tick === 'reject')).length);
  box.querySelectorAll('[data-apacceptkind]').forEach((b) => {
    b.onclick = () => send('accept', (o.rows || []).filter((r) => groupKey(r) === b.dataset.apacceptkind && r.state === 'accept' && goesNow(r)).map((r) => r.key), b);
  });
  const acc = $('ap-accept');
  if (acc) acc.onclick = () => {
    const keys = [...ticked].filter((k) => (o.rows || []).some((r) => r.key === k && r.tick === 'accept')), note = skipped();
    if (note) toast(note);
    if (keys.length || !note) send('accept', keys, acc);
  };
  const conf = $('ap-confirm');
  if (conf) conf.onclick = () => {
    const keys = [...ticked].filter((k) => (o.rows || []).some((r) => r.key === k && r.tick === 'confirm'));
    const notOpen = keys.filter((k) => !opened.has(k)), note = skipped();
    if (notOpen.length) return toast(`Open ${notOpen.map((k) => k.split(':')[1]).slice(0, 5).join(', ')} first: tap Open on each line.`);
    if (note) toast(note);
    if (!keys.length) { if (!note) toast('Tick at least one.'); return; }
    const k = keys.filter((x) => (o.rows || []).some((r) => r.key === x && r.over)).length;
    if (!k) return send('confirm', keys, conf);
    // 2.88.6: one reason and one tick for every row confirmed as the admin Claude works for; the others go through as usual.
    confirmOver(keys, k, conf);
  };
  // 2.88.9: rows ticked to take an accept back are never turned down with the others.
  box.querySelectorAll('[data-apreject]').forEach((b) => { b.onclick = () => send('reject', [...ticked].filter((k) => !(o.rows || []).some((r) => r.key === k && r.tick === 'unaccept')), b, { chip: b.dataset.apreject, note: ($('ap-note') || {}).value || '' }); });
  // 2.88.9: "Tick the ones you accepted" (tapped again: unticked), and Take back my accept for the rows ticked for it.
  box.querySelectorAll('[data-aptickmine]').forEach((b) => {
    b.onclick = () => {
      const keys = mineOf((o.rows || []).filter((r) => groupKey(r) === b.dataset.aptickmine && tickable(r))).map((r) => r.key);
      const all = keys.every((k) => ticked.has(k));
      keys.forEach((k) => (all ? ticked.delete(k) : ticked.add(k)));
      box.querySelectorAll('[data-aptick]').forEach((c) => { c.checked = ticked.has(c.dataset.aptick); });
      count();
    };
  });
  const unacc = $('ap-unaccept');
  if (unacc) unacc.onclick = () => {
    const keys = [...ticked].filter((k) => (o.rows || []).some((r) => r.key === k && r.tick === 'unaccept'));
    if (!keys.length) return toast('Tick the ones you accepted first ("Tick the ones you accepted").');
    send('unaccept', keys, unacc);
  };
  box.querySelectorAll('[data-apdropall]').forEach((b) => {
    b.onclick = () => dropRepairs(dropRows((o.rows || []).filter((r) => groupKey(r) === b.dataset.apdropall && !doneNow.has(r.key))), b);
  });
  // 2.88.2: Dismiss on a row that cannot go ahead as it is: only that row is ticked and the reasons to turn it down open.
  box.querySelectorAll('[data-apdismiss]').forEach((b) => {
    b.onclick = () => {
      // 2.88.8: a bank line repair is dropped with a reason box (the drop on Fix the money), not with the chips.
      const r = (o.rows || []).find((x) => x.key === b.dataset.apdismiss);
      if (r && r.group === 'rep') return dropRepairs([r], b);
      ticked.clear(); ticked.add(b.dataset.apdismiss);
      box.querySelectorAll('[data-aptick]').forEach((c) => { c.checked = ticked.has(c.dataset.aptick); });
      count();
      const d = box.querySelector('#ap-bar details'); if (d) { d.open = true; d.scrollIntoView({ block: 'center' }); }
      toast('Choose why it is turned down: Wrong record, Already fixed or Not sure.');
    };
  });
}

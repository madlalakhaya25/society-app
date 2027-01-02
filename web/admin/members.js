// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Find a member (2.10.0: with the lists that were on Home: joining fee not paid, no family list, paused, on hold, and the
// numbers as filter counts; Add a member is here too), the member page, Record a payment, and downloads for Excel with
// reminders one after another.
import { db, doc, getDoc, collection, query, where, getDocs } from './backend.js';
import { esc, fmtDate, R, wa, first, sc, nameCase, itemText } from './format.js';
import { aheadGifts, payGifts } from './helprows.js'; // 2.105.0
import { holdsList, memberHolds, msOf } from './holds.js';
import { proofText, factsFrom, editedNote } from './proofread.js';
import { recordForm } from './record.js';
import { PZ, S, $, sp, full, superAdmin, aloneNow } from './state.js';
import { superHtml, superWire } from './super.js';
import { loading, view, viewIn, backFind, backMoney, roster, busy, toast, kv, run, twoStep, empty, runBg, sameSlipMsg, linkOut, wireCopy, sentToSecond, pageCheck, waitSlot, notLoaded, stillHere, readFailed } from './shell.js';
import { findCounts } from './adminnav.js';
import { moneyRow } from './aprows.js';
import { askCorrectForm, canPutBack } from './famchange.js';
import { slipLink, certHistoryHtml, personSheet, askText, askSure, recDeps, fileForUpload, proofFacts, canWithdraw, askReject } from './todoitems.js';
import { reasonHtml } from './reasons.js';
import { memberMore } from './todomore.js';
import { feeMsg, payLinkMsg } from './remindmsg.js';
import { icon } from './ui.js';
import { panes, paneHtml, showPane } from './beside.js'; // 2.98.0
import { flushUndo } from './todo.js';
import { reporterBox } from './deathform.js';
import { kinCard, kinWire } from './kin.js';
import { leftCard, leftWire } from './leftundo.js';
import { refundOwes } from './owes.js';
import { wordOf, groupOf, PARTS, people, dueLine, initials, contribRow, supportRow, feeRow, memberRow, shortDate, cellWords } from './memberstate.js'; // 2.124.0
import { beadSign } from './beads.js';
import { topUpNote } from './topup.js'; // 2.83.0
import { rejectedHtml, noReason, undoneWho, withdrawnWho, creditWords, addedByHand } from './saywhy.js'; // 2.128.0: why it does not count
import { amountRightAsk, LABEL as RIGHT } from './amountright.js'; // 2.93.0: one button, less or more
import { backHtml, bringBack } from './bringback.js'; // 2.93.0: one button, Re-open or Restore
import { clueSlot } from './flags.js';
import { paintClues } from './holdclue.js'; // 2.106.0: Check first, on a member on hold
import { waitOn, waitFor, listsLocked, sameEntry, parentRel, mainEntry, ASKED_HOW, WAIT_DAYS, NEWBORN_DAYS, MAX_NEW, threeOn, waitLong, waitSay, rulesWant } from './waiting.js';
/** The member accepted the rules the society asks for, or newer ones (2.28.0, the same rule as rules.rulesAccepted on the server). */
const rulesAccepted = (m, soc) => { const want = rulesWant(soc), v = String((m.rules && m.rules.version) || ''); return !want || v === want || (/^\d{4}-\d{2}-\d{2}$/.test(v) && v > want); };

/* ---------- find and member page ---------- */
// 2.124.0 (the owner's choice from drawings): the filters are the rows of "Who Needs Something": [filter, words, sign, tone].
const FILTERS = [['fee', 'Joining Fee Not Paid', 'coins', 'warn'], ['hold', 'On Hold', 'stop', 'bad'], ['paused', 'Paused', 'clock', 'bad'], ['nofam', 'No Family List', 'users', 'info'], ['waiting', 'Waiting List', 'list', 'mut']];
/** The one short line under each of them. s: the roster numbers, or null while they are on their way. */
const doorLine = (k, s) => ({ fee: s ? `${s.fee} of ${s.all} have paid` : '', hold: 'A contribution is late', paused: 'The joining fee is late', nofam: 'They have not added anyone', waiting: s ? `${s.all} of ${s.max} places taken` : '' })[k];
const GROUPS = ['A', 'B', 'C', 'D'];
const filterName = (f) => (FILTERS.find((x) => x[0] === f) || [])[1] || (/^g[A-D]$/.test(f) ? 'Group ' + f.slice(1) : '');
/** Lists that send a reminder on WhatsApp (as the Joining fees and No family list screens on Home did). Paused is the fee, overdue. */
const REMIND = { fee: 'reg', paused: 'reg', nofam: 'nofam' };
/** The reminder for one member on such a list. */
function remindMsg(kind, e) {
  return kind === 'reg'
    ? feeMsg(S.soc, S.soc.regFee, e)
    : `Sawubona ${first(e.n)}. A reminder from ${S.soc.name || 'the society'}: please register your family list for ${e.bp} so your family can be supported. Thank you!`;
}
/** The roster numbers (Home's Numbers boxes before 2.10.0), kept for a minute so tapping a filter does not ask again. */
async function summaryNow() {
  if (S.sum && Date.now() - S.sum.at < 60e3) return S.sum.s;
  const s = await roster('summary'); S.sum = { s, at: Date.now() }; return s;
}
/** One line: the numbers that are not on a row (under Groups), or what the chosen list is. */
function sumLine(s, f, total) {
  if (!s) return '';
  if (f === 'fee') return `${total} of ${s.all} active members have not paid the joining fee.`;
  if (f === 'nofam') return `${total} of ${s.active} active members have no family list.`;
  if (f === 'paused') return `${total} ${total === 1 ? 'member is' : 'members are'} paused: the joining fee is not paid after the pay-by date.`;
  if (f === 'hold') return `${total} ${total === 1 ? 'member has' : 'members have'} support on hold (a contribution not paid).`;
  if (f === 'waiting') return `${total} on the waiting list (${s.all} of ${s.max} places taken).`;
  if (f) return `${total} ${total === 1 ? 'member' : 'members'} in ${filterName(f)}.`;
  return `${s.active} active members${s.paused ? `, and ${s.paused} paused` : ''}.`;
}
/**
 * Find a member: the search and the filters run on the server (adminRoster find), so the member list never comes to the phone.
 * 2.124.0 (the owner's choice from drawings, 31 December 2026): the search is in a navy band with Add; under it, before a search, Who Needs
 * Something (a row for each filter, with its count) and the groups. A search shows those who need something first, then all in order, then
 * those who left (the server's order, before it cuts the list at 60). A chosen list says which one it is, with Show All to leave it, its
 * reminders, "Extend the Deadline" for the fee, and Remind on each row. The Excel download is a sign (its words are read out).
 */
export function findView(q) {
  S.filter = S.filter || '';
  const f = S.filter, kind = REMIND[f], two = panes(); // 2.98.0: on a laptop the member opens beside the list (memberIn)
  const csv = `<button class="icob" type="button" id="f-csv" aria-label="Download for Excel" title="Download for Excel">${icon('download')}</button>`;
  view(`<section class="findp">${two ? '<div class="split beside" id="fsplit"><div class="slist" data-scrolls="find" role="group" aria-label="Members">' : ''}<div class="fband"><div class="fbt"><h1>Find a Member</h1><button class="fadd fin" type="button" data-go="add" aria-label="Add a member">${icon('userplus')}Add</button></div>
      <div class="hsearch"><svg class="i" aria-hidden="true"><use href="#i-search"/></svg><label for="fq" class="sr-only">Find a member</label><input id="fq" type="search" placeholder="Name, BP or cellphone" title="Press / to jump here" value="${esc(q || '')}" autocomplete="off" enterkeyhint="search"></div></div>
    ${f ? `<div class="fnow"><h2>${filterName(f)}</h2><button type="button" class="chip2 on" data-filter="${esc(f)}" aria-label="Show all, not only ${filterName(f)}">Show All${icon('x')}</button></div>` : `<div id="fhome"><h2 class="fsec">Who Needs Something</h2>
      <div class="flist">${FILTERS.map(([k, l, sign, tone]) => `<button type="button" class="fdoor ${tone}" data-filter="${k}"><span class="bdot" aria-hidden="true">${icon(sign)}</span><span class="t">${l}<small id="fl-${k}">${doorLine(k, null)}</small></span><small class="c" id="fc-${k}"></small>${icon('chev', 'i ich')}</button>`).join('')}</div>
      <h2 class="fsec" id="fgr-h">Groups</h2><div class="fgroups" role="group" aria-labelledby="fgr-h">${GROUPS.map((g) => `<button type="button" data-filter="g${g}" aria-label="Group ${g}">${g}</button>`).join('')}</div><p class="muted" id="fsum"></p></div>`}
    ${kind ? `<button class="btn" type="button" id="f-all">${kind === 'nofam' ? 'Remind to Add a Family List' : 'Remind About the Joining Fee'}</button>` : ''}
    ${f === 'fee' && full() ? `<details class="card fold"><summary><h2>Extend the Deadline</h2></summary><p>Gives everyone who has not paid more days. If they are already late, the days count from today.</p><label for="rx-d">Extra days</label><input id="rx-d" type="number" min="1" max="60" value="7"><button class="btn" type="button" id="rx-go">Extend the Deadline</button></details>` : ''}
    ${f ? `<div class="fmeta"><p class="muted" id="fsum" aria-live="polite"></p>${csv}</div>` : ''}
    <div id="fres"></div>${two ? `</div>${paneHtml('fpane', '<p class="muted bshint">Choose a member on the left to see them here.</p>')}</div>` : ''}</section>`);
  S.cur = 'find';
  const res = $('fres'), gone = () => !res.isConnected; // another list or page was opened: a late answer draws nothing in it
  let seq = 0, timer = 0, sum = null;
  summaryNow().then((s) => {
    sum = s; if (gone() || !$('fsum') || f) return;
    const c = findCounts(s);
    FILTERS.forEach(([k]) => { const b = $('fc-' + k); if (!b) return; b.textContent = c[k]; $('fl-' + k).textContent = doorLine(k, s); b.closest('.fdoor').classList.toggle('zero', !c[k]); });
    $('fsum').textContent = sumLine(s, '');
  }, () => {});
  const now = Date.now();
  const rowOf = (e) => {
    // The circle has the member's own colour; the word of the chosen list itself is not said again on every row (wordOf).
    const all = wordOf(e, now), w = kind || f ? wordOf(e, now, f) : all, name = esc(nameCase(`${e.n} ${e.s}`));
    const due = kind === 'reg' && !e.sent ? dueLine(e, now) : '', say = (tone, t) => (t ? `<small class="ws ${tone}">${t}</small>` : '');
    const under = !kind ? '' : `${e.sent ? say('info', 'Sent, waiting for a check') : ''}${w ? say(w.tone, w.word) : ''}${say(e.fd < now ? 'bad' : 'warn', due)}`;
    const right = kind ? '' : w ? `<small class="wd ${w.tone}">${w.word}</small>` : f && all ? '' : `<small class="wd ok">${people(e.fam || 0)}</small>`;
    const item = `<button class="mbr" type="button" data-bp="${esc(e.bp)}"><span class="av ${all ? all.tone : 'ok'}" aria-hidden="true">${esc(initials(e.n, e.s))}</span><span class="nm"><b>${name}</b><small>${esc(e.bp)}</small>${under}</span>${right}</button>`;
    return kind ? `<div class="mbrow">${item}${!e.sent && !e.dm && wa(e.c, '') ? `<a class="mini alt" href="${esc(wa(e.c, remindMsg(kind, e)))}" target="_blank" rel="noopener" aria-label="Remind ${name}">Remind</a>` : ''}</div>` : item;
  };
  const go = async () => {
    if (gone()) return;
    const s = $('fq').value.trim(), mine = ++seq;
    if ($('fhome')) $('fhome').hidden = s.length > 1;
    if (s.length < 2 && !f) { $('fres').innerHTML = ''; return; } // the rows of Who Needs Something are there instead
    let r;
    try { r = await roster('find', { q: s, filter: f }); } catch (e) { if (mine === seq && !gone()) readFailed(res, e, go, { sure: true }); return; }
    if (mine !== seq || gone()) return; // a newer search is on its way
    const shown = r.list, cut = r.total > shown.length, first = cut ? ` The first ${shown.length} are shown.` : '';
    // A chosen list says what it is; a search, how many there are.
    const count = `${r.total} member${r.total === 1 ? '' : 's'}${first && '.' + first}`, put = () => { if (mine === seq && !gone() && $('fsum') && f) $('fsum').textContent = s.length < 2 && sum ? sumLine(sum, f, r.total) + first : count; };
    put(); if (f && !sum) summaryNow().then((x) => { sum = x; put(); }, () => {});
    if (f && $('f-csv')) $('f-csv').hidden = !shown.length;
    const box = (list) => `<div class="flist">${list.map(rowOf).join('')}</div>`;
    // In parts for a search or a group; a chosen list is one. What was cut off at 60 is said under its own part, a whole part too.
    const parts = f && !/^g/.test(f) ? '' : PARTS.map(([k, words], i) => {
      const list = shown.filter((e) => groupOf(e, now) === k), more = Math.max(0, ((r.parts || [])[i] || 0) - list.length);
      return !list.length && !more ? '' : `<h2 class="fsec">${words}</h2>${list.length ? box(list) : ''}${more ? `<p class="muted">${more} more. Type more of the name to see them.</p>` : ''}`;
    }).join('');
    $('fres').innerHTML = !shown.length ? (f && s.length < 2 ? empty('Everyone is up to date.') : `<p class="muted">${/\d/.test(s) ? 'No member with that number.' : 'No one by that name. Try the BP number.'}</p>`)
      : `${f ? '' : `<div class="fmeta"><p class="muted">${count}</p>${csv}</div>`}${parts || box(shown)}`;
    markMember();
  };
  /** Everyone on the chosen list (and search), not only the first 60 shown. */
  const everyone = () => roster('find', { q: $('fq').value.trim(), filter: f, all: true }, 'Preparing…').then((r) => r.list);
  $('app').querySelector('section').addEventListener('click', async (ev) => {
    const b = ev.target.closest('#f-csv,#f-all'), id = b ? b.id : ''; // the sign inside the button is what is tapped
    if (id === 'f-csv') { try { downloadCsv('Members' + (f ? ' - ' + filterName(f) : ''), ROSTER_HEAD, rosterRows(await everyone())); } catch (e) { toast(e); } }
    if (id === 'f-all') { try { remindQueue((await everyone()).filter((e) => !e.sent && !e.dm), (e) => remindMsg(kind, e)); } catch (e) { toast(e); } }
  });
  if ($('rx-go')) $('rx-go').onclick = (ev) => twoStep(ev.target, () => run('adminRegExtend', { days: Number($('rx-d').value) }, 'Saving…').then((r) => { toast(`${r.n} member${r.n === 1 ? '' : 's'} got ${r.days} more day${r.days === 1 ? '' : 's'}.`, 'done'); S.sum = null; findView($('fq').value); }, (e) => toast(e)));
  $('fq').oninput = () => { clearTimeout(timer); timer = setTimeout(go, 250); }; go();
  if (!f && !S.was) $('fq').focus(); // 2.95.1: not when Back opened it (a phone's keyboard would cover the results)
}
/** Contributions a member paid from credit (money paid ahead), with the amount and date from the credit history when it is still there. */
function creditPaid(m) {
  return Object.entries(m.calls || {}).filter(([, v]) => v === 'credit').map(([id]) => {
    // The last time credit paid it (it can be paid again after an undo); without it, the levy less any part paid first (2.22.4).
    const u = (m.creditLog || []).filter((c) => c.amount < 0 && c.reason === `Used for ${id}`).pop();
    return { id, amount: u ? Math.abs(u.amount) : Number(S.soc.levy || 0) - Number((m.partBeforeCredit || {})[id] || 0), at: u ? u.at : null };
  });
}
/** 2.124.0: labels on this page start each word with a capital ("On Hold", "To Check"). */
const caps = (v) => sc(v).replace(/(^| )([a-z])/g, (x) => x.toUpperCase());
/** A stored day or time as "26 Dec", or ''. */
const shortDay = (v) => { const t = msOf(/^\d{4}-\d\d-\d\d$/.test(String(v || '')) ? `${v}T12:00:00+02:00` : v); return t ? shortDate(t) : ''; };
const PAY_TONE = { confirmed: 'ok', rejected: 'bad', undone: 'bad', 'to-check': 'warn' };
/** One line of money: the amount and what it is on the left, how it stands and the day on the right. more: what opens under it. */
function lineRow(amount, what, word, tone, day, more = '') {
  const line = `<span class="l"><b>${R(amount)}</b><small>${what}</small></span><span class="r"><b class="${tone}">${word}</b><small>${esc(day)}</small></span>`;
  return more ? `<details class="prow"><summary>${line}</summary><div class="pmore">${more}</div></details>` : `<div class="prow">${line}</div>`;
}
/** 2.105.0: Help to finish given from money paid ahead, as rows of Payments (helprows.js). The same money is in Credit History; nothing adds these up. */
const giftsHtml = (m) => aheadGifts(m.creditLog).map((g) => lineRow(g.amount, `Help to finish ${esc(g.call)} (${esc(g.no)}), ${g.from ? `moved from ${esc(g.from)}` : 'from money paid ahead'}`, 'Given', 'ok', shortDay(g.at))).join('');
/** What a payment paid: "for the joining fee and L-0006". */
const paidFor = (p) => (p.items || []).map((it) => (it === 'REG' ? 'the joining fee' : /^ADV/.test(it) ? itemText(it) : it)).join(', ');
/** A slip's link, on its own line here (slipLink joins it to the words before it). */
const slipLine = (x) => { const l = slipLink(x).replace(/^ · /, ''); return l ? `<p>${l}</p>` : ''; };
/** One payment. Tapped, it opens: its slip, which family it helped, who rejected, undid or withdrew it and why, and what can be done with it. */
function payRow(p, m, own) {
  const more = slipLine(p) + payGifts(p, m).map((l) => `<p class="muted">${esc(l)}</p>`).join('') + (topUpNote(p) ? `<p class="muted">${esc(topUpNote(p))}</p>` : '') + undoneHtml(p) + rejectedHtml(p) + withdrawnHtml(p)
    + (full() && !own && noReason(p) ? `<button type="button" class="btn alt sm" data-addwhy="${esc(p.no)}">Add Why</button>` : '')
    + (full() && !own && p.status === 'confirmed' && !p.topUpOf ? `<button type="button" class="btn alt sm" data-topup="${esc(p.no)}">${RIGHT}</button>` : '');
  return lineRow(p.amount, `${esc(p.no)}${paidFor(p) ? ` for ${esc(paidFor(p))}` : ''}`, caps(p.status), PAY_TONE[p.status] || 'mut', shortDay(p.paidOn) || shortDay(p.receivedAt), more);
}
/**
 * An undone payment on the member page (full admins): who undid it and why, and "Re-open: back to To do" (2.15.0), which sends it
 * back to Payments to check (adminReopenPayment). Not for one undone as a double of another payment: record a new payment instead.
 * 2.93.0 (fewer money tools): one "Bring it back" (bringback.js): Re-open, or Restore for one undone as a double (a super admin asks).
 */
function undoneHtml(p) {
  if (p.status !== 'undone') return '';
  return `${undoneWho(p)}${backHtml(p).replace(/^<br>/, '')}`;
}
/**
 * 2.82.0: a payment the admin who recorded it withdrew (withdraw.js): who, when and why. The member does not see it and nothing counts
 * it. A payment this admin recorded that still waits for its first check is withdrawn from the Reject box in Payments to check (2.93.0, todoitems.js askReject).
 */
function withdrawnHtml(p) {
  if (p.status === 'withdrawn') {
    const w = p.withdrawn || {};
    // 2.102.0: closed because its slip is on the payment recorded from the bank (linkslip.js).
    if (w.linkedTo) return `<p class="muted">The same payment as ${esc(w.linkedTo)}: its slip is there now. Linked by ${esc(w.by || 'an admin')}${w.at ? ', ' + esc(fmtDate(w.at)) : ''}. The member does not see this one.</p>`;
    return withdrawnWho(p);
  }
  // 2.93.0 (fewer money tools): withdrawn from the Reject box in Payments to check ("I recorded this by mistake"), not a button of its own.
  return canWithdraw(p) ? `<button class="btn alt sm" type="button" data-go="todo" data-tab="payments">Open in Payments to Check</button>` : '';
}
/**
 * Support holds on the member page (2.23.0), folded: each hold, newest first, with when it ended (when the payment reached the app).
 * A death on hold or less than 72 hours after a hold ended is never approved; a hold the app lifted itself never counts.
 */
function holdsFold(m) {
  const list = memberHolds(m);
  if (!list.length) return '';
  return `<details class="card fold"><summary><h2>Support Holds <span class="muted">(${list.length})</span></h2></summary><p class="muted">A death while on hold, or less than 72 hours after a hold ended, is never approved. A hold ends when the payment reached the app. "Lifted by the app" never counts.</p>${holdsList(list, esc, 20)}</details>`;
}
/** One support request on the member page, with the name check (2.17.0): on a name hold, or not accepted for the names. */
function reqLine(r) {
  const named = r.status === 'rejected' && r.rejectedFor === 'name-mismatch';
  const label = named ? 'Not Accepted: Names Do Not Match' : r.nameHold ? 'Names Do Not Match' : caps(r.status);
  const why = named ? `${(r.nameRejected && r.nameRejected.rejectAsk && r.nameRejected.rejectAsk.why) || ''} Rejected by ${r.rejectedBy || ''}.` : r.nameHold ? r.nameHold.why : '';
  // 2.17.2: a certificate an admin replaced is listed under it, with who, when, why and the old file.
  return `<div class="prow"><span class="l"><b>${esc(nameCase(r.person))}</b><small>${esc(r.no)}</small></span><span class="r"><b class="${named || r.nameHold || r.status === 'rejected' ? 'bad' : r.status === 'paid' ? 'ok' : r.status === 'approved' ? 'info' : 'warn'}">${esc(label)}</b><small>${esc(shortDay(r.receivedAt))}</small></span>
    ${why || slipLink(r) || (r.certFiles || []).length ? `<div class="pmore">${slipLine(r)}${why ? `<p class="muted">${esc(why)}</p>` : ''}${certHistoryHtml(r)}</div>` : ''}</div>`;
}
/**
 * The waiting period on a family-list row (2.21.0): "Supported from …" while the person waits, a baby with no wait, or nothing.
 * The same rule as the server (waiting.js, kept identical by a test).
 */
function waitLine(p) {
  if (p.deceasedAt) return '';
  const w = waitFor(p, S.soc), bad = (t) => `<small class="bad-t">${t}</small>`;
  // The member left and came back (the owner, 23 December 2026): the whole family waits again.
  if (w.waiting && w.back) return bad(`Supported from ${esc(fmtDate(w.from))} (waiting period: the member came back on ${esc(fmtDate(w.back))})`);
  // The same person on another member's list (2.21.0, p.alsoOn): this listing waits from its own date; To do, Possible doubles shows the other list.
  if (w.waiting) return bad(`Supported from ${esc(fmtDate(w.from))} (waiting period${w.also ? `: also on another member's list since ${esc(fmtDate(p.alsoOn.since))}, this listing waits ${waitLong(w.three)}` : ''})`);
  if (w.newborn && waitOn(S.soc) && w.listed >= waitOn(S.soc)) return `<small>Born ${esc(fmtDate(p.born))}, no waiting period (a parent added their baby)</small>`;
  return p.movedFrom ? `<small>Moved from ${esc(p.movedFrom.bp)}</small>` : '';
}
/** South African today, yyyy-mm-dd (the server's date for "today"). */
const saToday = () => new Date(Date.now() + 2 * 36e5).toISOString().slice(0, 10);
/**
 * When and how the member asked for this person (2.21.1): the day (today unless changed), how, and the proof when the day is
 * earlier than today. Recorded for the approving admin; an earlier day counts for the waiting period only after a super admin
 * verified it (Super admin on the member page).
 */
function askFields(i) {
  return `<label for="aqd${i}">When did the member ask?</label><input id="aqd${i}" type="date" value="${saToday()}" max="${saToday()}">
    <label for="aqh${i}">How?</label><select id="aqh${i}">${ASKED_HOW.map((h) => `<option value="${esc(h)}">${esc(h)}</option>`).join('')}</select>
    <div id="aqp${i}w" hidden><label for="aqp${i}">Proof (what shows they asked that day, at least 10 letters)</label><input id="aqp${i}" autocomplete="off" maxlength="300" placeholder="e.g. WhatsApp to Admin A on 25 Nov at 09:14">
    <p class="muted">An earlier day counts for the waiting period only after a super admin checks the proof.</p></div>`;
}
function askWire(i) { const d = $('aqd' + i); d.onchange = () => { $('aqp' + i + 'w').hidden = !(d.value && d.value < saToday()); }; }
const askedVals = (i) => ($('aqd' + i) && $('aqd' + i).value ? { askedOn: $('aqd' + i).value, askedHow: $('aqh' + i).value, ...($('aqd' + i).value < saToday() ? { askedProof: { note: $('aqp' + i).value } } : {}) } : {});
/** "Counted from: …" for a person on the list (2.21.1): the day the waiting period counts from, and a day asked not yet verified. */
function countedLine(p) {
  if (!waitOn(S.soc) || p.deceasedAt) return '';
  const w = waitFor(p, S.soc);
  if (!w.listed) return '';
  const unverified = !p.askedVerified && p.askedOn && p.askedOn < w.listed ? `. Asked on ${esc(fmtDate(p.askedOn))}, not verified` : '';
  return `<small>Counted from: ${w.asked && !w.back ? `asked on ${esc(fmtDate(w.counted))} (verified by super admin)` : w.back ? `the member came back on ${esc(fmtDate(w.back))}` : `approved on ${esc(fmtDate(w.listed))}`}${unverified}</small>`;
}
/** The main member's own waiting period (2.21.0): joined or came back on or after the start date, and not supported yet. */
function mainWait(m) {
  const e = mainEntry(m), w = waitFor(e, S.soc);
  return w.waiting ? `<p class="msg warn">${esc(m.name || 'The main member')} ${e.rejoined ? 'came back' : e.kin ? 'was put on the family list' : 'joined'} on ${esc(fmtDate(w.listed))}: supported from ${esc(fmtDate(w.from))}.</p>` : '';
}
/**
 * Move a baby to a parent's list (2.21.0): the parent's BP number, how the baby is related to them, the date of birth and that the
 * birth certificate was seen. A different full admin approves it. Resolves to the form's values, or null.
 */
function askMoveForm(p) {
  return new Promise((resolve) => {
    const old = $('ask'); if (old) old.remove();
    const d = document.createElement('div'); d.id = 'ask';
    d.innerHTML = `<div class="askbox" role="dialog" aria-modal="true" aria-labelledby="ask-t"><h2 id="ask-t">Move ${esc(p.name)} to a parent's list</h2>
      <p class="muted">A parent or step-parent who is a member and adds their own baby within ${NEWBORN_DAYS} days of birth: no waiting period. The baby leaves this list in the same step. Support never starts later than it would have here. A different full admin approves it.</p>
      <label for="mv-bp">Parent's BP number</label><input id="mv-bp" autocomplete="off" placeholder="e.g. BP-0123">
      <label for="mv-rel">The baby is the parent's</label><select id="mv-rel"><option value="Child">Child</option><option value="Stepchild">Stepchild</option></select>
      <label for="mv-born">Date of birth (from the birth certificate)</label><input id="mv-born" type="date" value="${esc(p.born || '')}" max="${new Date(Date.now() + 2 * 36e5).toISOString().slice(0, 10)}">
      <label class="check"><input type="checkbox" id="mv-seen"><span>I saw the birth certificate. It shows this member (or their spouse, for a stepchild) as a parent.</span></label>
      <p class="msg err hide" id="ask-e" role="alert"></p><button type="button" class="btn" id="ask-ok">Send for approval</button><button type="button" class="btn alt" id="ask-no">Cancel</button></div>`;
    document.body.appendChild(d);
    const done = (v) => { d.remove(); resolve(v); };
    const err = (t) => { const e = d.querySelector('#ask-e'); e.textContent = t; e.classList.remove('hide'); };
    d.querySelector('#ask-ok').onclick = () => {
      const v = { toBp: $('mv-bp').value.trim(), relationship: $('mv-rel').value, born: $('mv-born').value, bornSeen: $('mv-seen').checked };
      if (!v.toBp) return err("Type the parent's BP number.");
      if (!v.born) return err('Type the date of birth.');
      if (!v.bornSeen) return err('Tick that you saw the birth certificate.');
      done(v);
    };
    d.querySelector('#ask-no').onclick = () => done(null); d.onclick = (e) => { if (e.target === d) done(null); };
  });
}
/**
 * 2.98.0, on a laptop: a member's page is shown on the right of Find, with the list as it was (drawn first when the member was opened from
 * another page). It is the same page, opened by the same tap and with the same place in the browser's history. Under 1100 px: a page of its own.
 */
function memberIn(html) {
  if (!panes()) return view(html);
  if (!$('fpane') || S.cur !== 'find') { // from another page: Back stays on the member. 2.95.1: by Back, with the list's words and filter as they were
    if (S.was) S.filter = S.was.filter;
    findView(S.was ? S.was.q : ''); $('fsplit').classList.toggle('came', !!S.backTo && S.backTo.name !== 'Find');
  }
  const pane = $('fpane');
  viewIn(pane, html); pane.setAttribute('aria-label', (pane.querySelector('h1') || {}).textContent || 'The member'); $('fsplit').classList.add('has');
  markMember(); showPane(pane);
}
/** The row of the member shown on the right. */
function markMember() {
  const now = (($('fpane') && $('fpane').querySelector('[data-mbp]')) || {}).dataset;
  document.querySelectorAll('#fres [data-bp]').forEach((b) => { const on = !!now && b.dataset.bp === now.mbp; b.classList.toggle('on', on); if (on) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
}
/** Rules and privacy: accepted, or how to record their yes (full admins; at the top of More until it is). */
function rulesHtml(m, pOk, rOk) {
  const title = S.soc.rulesVersion ? 'Rules and Privacy' : 'Privacy Notice';
  if (pOk && rOk) { const a = S.soc.rulesVersion ? m.rules : m.popia; return `<details class="card fold"><summary><h2>${title}</h2></summary><p class="msg ok">Accepted${a.acceptedAt ? ` ${esc(fmtDate(a.acceptedAt))}` : ''}, ${esc(a.where || 'Member page')}${S.soc.rulesVersion && m.rules && m.rules.version ? `, rules of ${esc(m.rules.version)}` : ''}</p></details>`; }
  return `<details class="card fold" open><summary><h2>${title}: Not Accepted Yet</h2></summary><p class="muted">If ${esc(first(m.name))} cannot use the app, ask them on WhatsApp or in person, then record their yes here. Keep the WhatsApp message or voice note.</p>
    ${wa(m.cell, '') ? `<a class="btn wa" href="${esc(wa(m.cell, `Sawubona ${first(m.name)}. ${S.soc.name || 'Our group'} has updated ${S.soc.rulesVersion ? 'rules (shared in the WhatsApp group) and its privacy notice' : 'privacy notice'}. Please reply YES if you accept them. Thank you!`))}" target="_blank" rel="noopener">Ask on WhatsApp</a>` : ''}
    <label for="ac-h">How did they accept?</label><select id="ac-h"><option value="">Choose…</option><option>WhatsApp message</option><option>WhatsApp voice note</option><option>Phone call</option><option>In person</option></select>
    <label for="ac-d">Date</label><input id="ac-d" type="date"><button class="btn" type="button" id="ac-go">Record That They Accepted</button></details>`;
}
let DRAWN = null; // the member on the screen, the visit (S.navN) it was drawn in and its open tab: drawn again after a save, the tab stays
export async function memberView(bp) {
  const plain = (html) => `<section class="mpage" data-mbp="${esc(bp)}">${backFind()}<div class="scard idc"><div class="sc-h"><h1>${esc(bp)}</h1></div><div class="beadline" aria-hidden="true"></div></div>${html}</section>`;
  const wasTab = ((S.was || {}).page || {}).mtab || (DRAWN && DRAWN.bp === bp && DRAWN.n === S.navN ? DRAWN.tab() : ''); // by Back, or drawn again
  memberIn(plain(loading()));
  busy(true);
  const wait = $('app').querySelector('.mpage'); // gone when another page or member was opened meanwhile
  let m, pays = [], reqs = [], waitAdds = 0, loadErr = '', failed = null;
  const here = stillHere();
  try {
    m = (await getDoc(doc(db, `${sp()}/members/${bp}`))).data();
    const qs = [getDocs(query(collection(db, sp() + '/requests'), where('bp', '==', bp))), getDocs(query(collection(db, sp() + '/approvals'), where('bp', '==', bp)))];
    if (full()) qs.push(getDocs(query(collection(db, sp() + '/payments'), where('bp', '==', bp))));
    const [r, ap, p] = await Promise.all(qs); reqs = r.docs.map((d) => d.data()); pays = p ? p.docs.map((d) => d.data()) : [];
    waitAdds = ap.docs.map((d) => d.data()).filter((a) => a.status === 'waiting' && a.kind === 'add').length; // waiting additions count as taken, as the server counts them
  } catch (e) { failed = e; loadErr = e.message || 'Something went wrong.'; } finally { busy(false); }
  if (!wait.isConnected) return; // 2.98.0: another member was tapped in the list beside it meanwhile; 2.124.0: or Back, on a phone too
  if (loadErr && !m) {
    memberIn(plain('<div id="mfail"></div>'));
    readFailed($('mfail'), failed, () => memberView(bp));
    return;
  }
  if (!m) return memberIn(plain('<p class="msg err">Member not found.</p>'));
  if (failed) notLoaded(here, failed, () => memberView(bp)); // only reads: safe to ask again
  const fam = m.family || [];
  // An admin's own membership: a different admin changes it (the server refuses it too).
  const own = !!S.me.bp && bp === S.me.bp;
  const taken = fam.filter((p) => !p.deceasedAt).length + waitAdds, placesLeft = Math.max(0, 14 - taken);
  // 2.55.5: once lists are locked "Allow 7 days" opens nothing (the server refuses it), so it is not shown.
  const lockAt = S.soc.familyLockAt, locked = listsLocked(lockAt && lockAt.toMillis ? lockAt.toMillis() : 0);
  // Credit to give back to a member who left: More is open by itself, with it at the top, so it is not missed.
  const refundOpen = full() && m.status === 'left' && (Number(m.credit) > 0 || !!m.refund);
  // 2.124.0 (the owner's choice from drawings, 31 December 2026): the name card (name, BP number, cellphone, and how things stand now:
  // memberstate.js), what needs attention, three buttons (Record Payment, WhatsApp, Phone) and four tabs. Payments, Family and Requests have
  // their own things; More has everything else. A tab with something that needs attention has a gold bead. Every button and its two-admin or
  // tap-twice step is as before.
  const gone = !!m.mainDeceasedAt, living = fam.filter((p) => !p.deceasedAt).length, active = m.status === 'active';
  const pOk = !!(m.popia && m.popia.version === (S.soc.popiaVersion || '1')), rOk = rulesAccepted(m, S.soc);
  const openReqs = reqs.filter((r) => r.nameHold || !['paid', 'rejected'].includes(r.status)).length;
  const tabs = [...(full() ? [['pay', 'Payments', 0, pays.some((p) => p.status === 'to-check')]] : []), ['fam', 'Family', living, false], ['req', 'Requests', reqs.length, openReqs > 0], ['more', 'More', 0, full() && (refundOpen || !pOk || !rOk)]];
  let tab = tabs.some((t) => t[0] === wasTab) ? wasTab : refundOpen ? 'more' : tabs[0][0];
  const lost = failed ? '<p class="msg warn">This could not load. Open the member again.</p>' : ''; // never "none" when it was not read
  const rowIn = (r) => `<span class="lb">${r.label}</span><p class="ln${r.tone === 'bad' ? ' red' : ''}"><b${r.label === 'Contributions' ? ' id="m-owes"' : ''}>${esc(r.value)}</b>${r.small ? `<small>${esc(r.small)}</small>` : ''}</p>${r.failed ? '<button class="mini alt" type="button" id="m-owes-go">Try Again</button>' : ''}`;
  // The rows of the name card, now and when the server has said what they owe (full admins, active members); drawn again only when changed.
  const rowsOf = (info) => ({ 'mr-m': memberRow(m), 'mr-c': full() && active ? contribRow(m, info) : null, 'mr-s': supportRow(m, S.soc, { pays, sees: full(), info }), 'mr-f': feeRow(m, S.soc, { pays, info }) });
  let rows = rowsOf(undefined);
  const rowLi = (id) => { const r = rows[id]; return !r ? '' : `<li class="${r.tone}" id="${id}">${beadSign(r.sign)}<div${id === 'mr-c' || id === 'mr-s' ? ' aria-live="polite"' : ''}>${rowIn(r)}</div></li>`; };
  const tel = String(m.cell || '').replace(/[^\d+]/g, ''), greet = wa(m.cell, `Sawubona ${first(m.name)}. `);
  const acts = [m.status !== 'left' ? `<button type="button" class="p fin" id="rec-go" aria-expanded="false" aria-controls="rec-fold">${icon('coins')}Record Payment</button>` : '',
    ...(gone ? [] : [greet ? `<a href="${esc(greet)}" target="_blank" rel="noopener" aria-label="WhatsApp ${esc(first(m.name))}">${icon('chat')}WhatsApp</a>` : '', tel ? `<a href="tel:${esc(tel)}" aria-label="Phone ${esc(first(m.name))}">${icon('phone')}Phone</a>` : ''])].filter(Boolean).join('');
  const panel = (k, html) => `<div role="tabpanel" id="mp-${k}" aria-labelledby="mt-${k}"${k === tab ? '' : ' hidden'}>${html}</div>`;
  const kin = kinCard(m), kinNow = gone || !m.popia, folds = full() || !!holdsFold(m) || (!!kin && !kinNow);
  memberIn(`<section class="mpage" data-mbp="${esc(bp)}">${backFind()}
    <div class="scard idc"><div class="sc-h"><h1>${esc(nameCase(`${m.name || ''} ${m.surname || ''}`))}</h1><p class="idn"><span>${esc(m.bp)}</span>${m.cell ? `<span>${esc(cellWords(m.cell))}</span>` : ''}</p></div><div class="beadline" aria-hidden="true"></div>
      <ul class="sc-r" role="list">${['mr-m', 'mr-c', 'mr-s', 'mr-f'].map(rowLi).join('')}</ul></div>
    ${full() && m.onHold ? clueSlot(bp) : ''}${kinNow ? kin : ''}
    ${full() && m.status === 'waiting' ? '<button class="btn" type="button" id="act-go">Move onto the Main List</button>' : ''}
    ${acts ? `<div class="act3">${acts}</div>` : ''}
    ${m.status !== 'left' ? '<details class="card fold fin" id="rec-fold" hidden><summary><h2>Record a Payment</h2></summary><p class="muted">For cash given to you, or a bank payment the member sent you proof of (for example on WhatsApp).</p><div id="rec-box"></div></details>' + waitSlot() : ''}
    <div class="mtabs" role="tablist" aria-label="This member">${tabs.map(([k, l, n, mark]) => `<button type="button" role="tab" id="mt-${k}" data-mtab="${k}" aria-controls="mp-${k}" aria-selected="${k === tab}" tabindex="${k === tab ? 0 : -1}">${l}${n ? ` <b>${n}</b>` : ''}<i class="tdot" id="md-${k}"${mark ? '' : ' hidden'}><span class="sr-only">, needs attention</span></i></button>`).join('')}</div>
    ${full() ? panel('pay', lost || (pays.length || creditPaid(m).length || aheadGifts(m.creditLog).length ? `<div class="flist">${creditPaid(m).map((c) => lineRow(c.amount, `For ${esc(c.id)}, from money paid ahead`, 'Paid', 'ok', shortDay(c.at))).join('')}${giftsHtml(m)}${pays.sort((a, b) => (a.no < b.no ? 1 : -1)).map((p) => payRow(p, m, own)).join('')}</div>` : '<p class="muted">No payments yet.</p>')) : ''}
    ${panel('fam', `${mainWait(m)}${fam.length ? `<div class="flist" id="famrows">${fam.map((p, n) => `<button type="button" class="frow${fam.length > 5 && n >= 5 ? ' hide' : ''}" data-person="${esc(p.id)}"><span class="nm"><b>${esc(nameCase(p.name))}</b><small>${p.role === 'next-of-kin' ? `Next of kin, covered${p.relationship ? ` (${esc(p.relationship)})` : ''}` : esc(p.relationship || 'Dependant')}</small>${p.cell ? `<small>${esc(cellWords(p.cell))}</small>` : ''}${p.deceasedAt ? `<small>Passed away ${esc(p.deceasedAt)}</small>` : ''}${p.requestNo ? `<small>Support request ${esc(p.requestNo)}</small>` : ''}${waitLine(p)}${countedLine(p)}</span>${icon('chev', 'i ich')}</button>`).join('')}</div>${fam.length > 5 ? `<button type="button" class="btn alt" id="fam-all">Show All ${fam.length}</button>` : ''}` : '<p class="muted">No family list yet.</p>'}
      <details class="card fold"><summary><h2>Add People</h2></summary>
        <p class="plc ${placesLeft ? '' : 'full'}" id="ap-places"><b>${Math.min(14, taken)} of 14, ${placesLeft ? `${placesLeft} ${placesLeft === 1 ? 'place' : 'places'} left` : 'full'}</b></p>
        ${placesLeft ? `<p class="muted">Fill in one block for each person. Tap "Add Another Person" for more.</p>
        <div id="ap-rows"></div><button class="btn alt" type="button" id="ap-more">Add Another Person</button>
        ${waitOn(S.soc) ? `${reasonHtml('ap-why', 'addMore', { label: `Why (only for more than ${MAX_NEW} new people in 12 months: full admins, and a different full admin approves)`, attrs: 'maxlength="300"', none: 'Not needed' })}` : ''}
        <p class="muted">A different admin approves them before they are added.</p><button class="btn" type="button" id="ap-go">Send for Approval</button>` : '<p class="muted">This list is full. Remove someone first.</p>'}
        ${!full() ? '' : locked ? '<p class="muted">Family lists are closed. Members enter their own first list once, on the member page. After that, an admin adds people here.</p>' : `<h3>Or Let ${esc(first(m.name))} Add Them</h3><p class="muted">Opens their family list on the member page for 7 days, so they can add people themselves (as with the old family form).${m.familyOpenUntil && m.familyOpenUntil.toMillis && m.familyOpenUntil.toMillis() > Date.now() ? ` Open now until ${esc(fmtDate(m.familyOpenUntil))}.` : ''}</p><button class="btn alt" type="button" id="al-go">Allow 7 Days</button><div id="al-out"></div>`}</details>
      ${waitOn(S.soc) ? `<details class="card fold"><summary><h2>Waiting Period</h2></summary><p class="muted">People added on or after ${esc(fmtDate(waitOn(S.soc)))} are supported ${WAIT_DAYS} days after they are added, and so is a main member who joined since then. When a member comes back after leaving, the whole family waits ${WAIT_DAYS} days again.${threeOn(S.soc) ? ` From ${esc(fmtDate(threeOn(S.soc)))}: three months instead of ${WAIT_DAYS} days, for everyone added, joining or coming back on or after that day.` : ''} A baby added by a parent within ${NEWBORN_DAYS} days of birth does not wait.</p></details>` : ''}`)}
    ${panel('req', `${lost || (reqs.length ? `<div class="flist">${reqs.map(reqLine).join('')}</div>` : '<p class="muted">No support requests.</p>')}
    ${(() => {
      const can = (m.status === 'active' ? [{ id: 'main', name: `${m.name} ${m.surname} (the member)` }] : []).concat(fam.filter((p) => (p.requestNo ? reqs.some((r) => r.no === p.requestNo && r.status === 'rejected') : !p.deceasedAt)).map((p) => ({ id: p.id, name: p.name })));
      return `<details class="card fold fin"><summary><h2>Report a Death</h2></summary><p class="muted">For a member who cannot use the app: the family sends you the death certificate (for example on WhatsApp). Never remove a person who passed away: report the death here.</p>
        <label for="rd-p">Who passed away?</label><select id="rd-p"><option value="">Choose…</option>${can.map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('')}</select>
        <label for="rd-d">Date of death</label><input id="rd-d" type="date">
        <label for="rd-c">Who is reporting (full name)</label><input id="rd-c" value="${esc(`${m.name} ${m.surname}`)}">
        <label for="rd-cc">Their cellphone</label><input id="rd-cc" inputmode="tel" value="${esc(m.cell || '')}">
        <label for="rd-f">Death certificate (photo or PDF)</label><input id="rd-f" type="file" accept="image/*,application/pdf">
        <label class="check"><input type="checkbox" id="rd-ok"><span>The family gave me this information and the certificate.</span></label>
        <button class="btn" type="button" id="rd-go">Send the Report</button></details>`;
    })()}`)}
    ${panel('more', `${refundOpen ? refundHtml(m) : ''}${full() && !(pOk && rOk) ? rulesHtml(m, pOk, rOk) : ''}${full() ? '<div id="m-warn"></div>' : ''}
      <h2 class="fsec">Details</h2><div class="card">${kv([['Status', caps(m.status)], ['Joined', fmtDate(m.joinedAt)], ...(m.rejoinedAt ? [['Came back', fmtDate(m.rejoinedAt)]] : []), ...(m.invite && m.invite.group ? [['Group', m.invite.group]] : []), ...(full() ? [['Credit', Number(m.credit) > 0 ? R(m.credit) + ' (pays the next contribution)' : 'None']] : []), ...(full() && m.early && Number(m.early.left) > 0 ? [['Kept for Help to finish', `${R(m.early.left)} (early help: ${(m.early.marks || []).filter((x) => x.left > 0).map((x) => x.pay).join(', ')}; never pays contributions)`]] : []), ['Privacy accepted', m.popia ? 'Yes' : 'Not yet']])}</div>
      <div class="folds fin"><details class="card fold fin"><summary><h2>Edit Details</h2></summary>${own ? '<p class="muted">This is your own membership, so a different admin changes it.</p>' : ''}<label for="ed-n">Name(s)</label><input id="ed-n" value="${esc(m.name)}"><label for="ed-s">Surname</label><input id="ed-s" value="${esc(m.surname)}"><label for="ed-c">Cellphone</label><input id="ed-c" value="${esc(m.cell)}" inputmode="tel"><button class="btn" type="button" id="ed-go"${own ? ' disabled' : ''}>Save</button></details>
      <details class="card fold fin"><summary><h2>Help Them Sign In</h2></summary><p class="muted">For a member who forgot their secret code, or thinks someone else knows it. They open the link, type the last 4 digits of their cellphone number and choose their own new code. Admins never see codes. It works once, for 48 hours. Their old code works until they choose the new one.</p><button class="btn alt" type="button" id="ln-go">Send Sign-in Link</button><div id="ln-out"></div></details>
      ${full() && m.status === 'active' ? `<details class="card fold" id="pl-fold"><summary><h2>Their Own Pay Link</h2></summary><p class="muted">A private page for ${esc(first(m.name))}: their first name, BP number, what they owe and our bank details, where they send their proof without a code. Only for them: it works 14 days, for one proof, and a new link stops the one before. You send it on WhatsApp yourself. The proof waits for a check by a different admin, as always.</p><p id="pl-now" class="muted"></p><button class="btn alt" type="button" id="pl-go">Make a Pay Link</button> <button class="btn alt" type="button" id="pl-stop">Stop Their Link</button><div id="pl-out"></div></details>` : ''}</div>
      ${full() ? `<h2 class="fsec">Money</h2>
      <div class="folds"><div id="m-extra"></div>
      <details class="card fold fin"><summary><h2>Credit (Correct)</h2></summary><p class="muted"><b>Money they paid that is not in the app</b> (paid ahead, paid twice, or more than was recorded) is recorded as a payment with its proof: a different admin confirms it, and the extra is kept as their credit.</p><button class="btn" type="button" id="cr-pay">Record It as a Payment</button><p class="muted" style="margin-top:12px">Take credit off only to correct credit added by mistake. Credit pays open contributions by itself: never take it off to pay one. A different full admin approves it (Approvals); only then does it come off, kept in the credit history with your reason.</p><input type="hidden" id="cr-d" value="-1"><p class="muted" id="cr-h" style="margin:8px 0 0">Current credit: ${R(m.credit || 0)}.</p><label for="cr-a" id="cr-al">Amount to take off (R)</label><input id="cr-a" inputmode="numeric"><label for="cr-f" id="cr-fl">Payment number (optional)</label><input id="cr-f" placeholder="Optional">${reasonHtml('cr-r', 'creditOff', { attrs: 'placeholder="e.g. Added by mistake"' })}<button class="btn bad" type="button" id="cr-go">Check and Send for Approval</button></details>
      ${(m.creditLog || []).length ? `<details class="card fold"><summary><h2>Credit History <span class="muted">(now ${R(m.credit || 0)})</span></h2></summary><div>${(m.creditLog || []).slice().reverse().map((c) => `<div class="prow"><span class="l"><b>${c.amount < 0 ? '−' : '+'}${R(Math.abs(c.amount))}</b><small>${esc(creditWords(c))}${c.ref ? ` (${esc(c.ref)})` : ''}</small></span><span class="r"><small>${esc(shortDay(c.at))}</small>${addedByHand(c) ? '' : `<small>${esc(c.by || '')}</small>`}</span></div>`).join('')}</div></details>` : ''}
      </div><div id="m-more"></div>` : ''}
      ${folds ? '<h2 class="fsec">Membership</h2><div class="folds">' : ''}
      ${kinNow ? '' : kin}${holdsFold(m)}
      ${!full() ? '' : `${pOk && rOk ? rulesHtml(m, pOk, rOk) : ''}
      <details class="card fold fin"><summary><h2>ID Number${m.idLast4 ? ` <span class="muted">…${esc(m.idLast4)}</span>` : ''}</h2></summary><p class="muted">Optional. Only a scrambled copy and the last 4 digits are kept. It shows in To do (Possible doubles) when another member has the same ID number (one person, two memberships).</p><label for="id-n">ID number</label><input id="id-n" inputmode="numeric" maxlength="13" autocomplete="off" placeholder="${m.idLast4 ? 'Saved: ending ' + esc(m.idLast4) : '13 digits'}"><button class="btn" type="button" id="id-go">Save</button>${m.idLast4 ? ' <button class="btn alt" type="button" id="id-rm">Remove</button>' : ''}</details>
      ${(m.removed || []).length ? `<details class="card fold"><summary><h2>Removed from the List (${m.removed.length})</h2></summary>${m.removed.map((p) => `<div class="urow"><span><b>${esc(p.name)}</b><br><span class="muted">${esc(p.role === 'next-of-kin' ? 'Next of kin' : 'Dependant')}, added ${esc(fmtDate(p.addedAt))}, removed ${esc(fmtDate(p.removedAt))} by ${esc(p.removedBy)}: ${esc(p.reason)}</span></span>${full() && !own && m.status !== 'left' && canPutBack(p) ? `<button type="button" class="mini alt" data-putback="${esc(p.id)}">Put Back</button>` : ''}</div>`).join('')}</details>` : ''}
      ${leftCard(m, own)}
      ${m.status === 'left' ? `<details class="card fold"><summary><h2>Bring Back</h2></summary><p class="muted">Left${m.leftAt ? ' on ' + esc(fmtDate(m.leftAt)) : ''}${m.leftReason ? ': ' + esc(m.leftReason) : ''}.</p><p class="muted">${esc(first(m.name))} comes back with the same BP number and family list. Every contribution missed while away is added to what they owe, and support stays on hold until it is all paid.</p><p class="muted">${waitOn(S.soc) ? `The whole family waits again before they are supported: ${esc(waitSay(S.soc, Date.now(), fmtDate))}. ` : ''}A death while they had left is never supported.</p>${reasonHtml('bk-r', 'back', { label: 'Why are they coming back?', attrs: 'placeholder="e.g. Explained why she could not be reached"' })}<button class="btn" type="button" id="bk-go"${own ? ' disabled' : ''}>Bring Back</button></details>` : ''}
      ${m.status !== 'left' ? `<details class="card fold"><summary><h2>Mark as Left</h2></summary><p class="muted">Their whole family stops being supported. Their BP number is never reused. Tap twice; it is kept in the activity log with your reason.</p>${reasonHtml('lf-r', 'left', { label: 'Reason' })}<button class="btn bad" type="button" id="lf-go">Mark as Left</button></details>` : ''}`}
      ${superAdmin() ? superHtml(m, pays) : ''}${folds ? '</div>' : ''}`)}</section>`);
  S.keep = () => ({ mtab: tab }); // Back opens the same tab again
  DRAWN = { bp, n: S.navN, tab: () => tab };
  const openTab = (k, focus) => {
    tab = k;
    for (const [t] of tabs) { const b = $('mt-' + t), on = t === k; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; $('mp-' + t).hidden = !on; }
    if (focus) $('mt-' + k).focus();
  };
  tabs.forEach(([k], i) => {
    const b = $('mt-' + k); b.onclick = () => openTab(k);
    b.onkeydown = (ev) => { const to = { ArrowRight: i + 1, ArrowLeft: i - 1 + tabs.length, Home: 0, End: tabs.length - 1 }[ev.key]; if (to != null) { ev.preventDefault(); openTab(tabs[to % tabs.length][0], true); } };
  });
  // 2.124.0: an answer or a save that ends after another member or page was opened never draws this one over it, or in it.
  const page = $('app').querySelector('.mpage'), mine = (id) => page.querySelector('#' + id), again = () => { if (page.isConnected) memberView(bp); };
  const famOp = (op, personId, extra, msg) => run('adminFamily', { bp, op, personId, ...extra }, 'Saving…').then((r) => { toast(r && r.second ? r.note : msg, r && r.second ? 'sent' : 'done'); again(); }, (e) => toast(e)); // r.second: a protected name, for a second full admin (2.17.0)
  if (m.onHold) paintClues($('app')); // 2.106.0: Check first, a bank line or an undone payment (full admins)
  kinWire(m, again);
  leftWire(m, again);
  memberMore(bp, m, $('m-more'), (n) => { mine('md-more').hidden = !(n || refundOpen || !pOk || !rOk); }).catch(() => {}); // 2.26.0: Paid by, Claude's warnings and Extra time (full admins, loaded after the page)
  // 2.32.0: what they owe now (full admins, active members; the same answer as Record a payment). Until it is here the rows say Checking.
  const contrib = (info) => {
    if (!page.isConnected) return;
    const was = rows; rows = rowsOf(info);
    for (const [id, r] of Object.entries(rows)) {
      const li = mine(id); if (!li || JSON.stringify(r) === JSON.stringify(was[id])) continue;
      const box = li.lastElementChild, held = box.contains(document.activeElement);
      li.className = r.tone; li.querySelector('.bsign').outerHTML = beadSign(r.sign); box.innerHTML = rowIn(r);
      if (held) { box.tabIndex = -1; (mine('m-owes-go') || box).focus({ preventScroll: true }); } // Try Again was tapped: the focus stays in this row
    }
    if (mine('m-owes-go')) mine('m-owes-go').onclick = () => { contrib(undefined); askOwed(); };
  };
  const askOwed = () => run('adminOwed', { bp }, false).then(contrib, () => contrib(null));
  if (rows['mr-c']) askOwed();
  const famAll = $('fam-all'); if (famAll) famAll.onclick = () => { $('app').querySelectorAll('.frow.hide').forEach((r) => r.classList.remove('hide')); famAll.remove(); };
  $('app').querySelectorAll('[data-person]').forEach((b) => { b.onclick = async () => {
    const p = fam.find((x) => x.id === b.dataset.person); if (!p) return;
    if (own) return toast('This is your own family list, so a different admin changes it.', 'hint');
    const act = await personSheet(p, { move: full() && !!waitOn(S.soc) && !p.deceasedAt && !p.requestNo && p.role !== 'next-of-kin' });
    if (act === 'fix') {
      const n = await askText('Correct the name', { label: 'Full name', value: p.name, ok: 'Save name' });
      if (!n || n === p.name) return;
      // 2.21.0: a change that keeps none of the first names is a different person: sent for approval as a new person (new date).
      if (waitOn(S.soc) && !sameEntry(p, n)) {
        const why = await askText(`${n} is a different person, not a spelling fix`, { label: `Why is ${n} taking ${p.name}'s place? They are sent for approval as a new person: a new date, so the waiting period starts again: ${waitSay(S.soc, Date.now(), fmtDate)}.`, reasons: 'replace', ok: 'Send for approval' });
        if (why) famOp('fix', p.id, { person: { name: n }, reason: why }, 'Sent for approval');
        return;
      }
      famOp('fix', p.id, { person: { name: n } }, 'Name fixed');
    }
    else if (act === 'correct') { const v = await askCorrectForm(p, RELS); if (v) famOp('correct', p.id, { person: v }, 'Sent for approval'); }
    else if (act === 'move') { const v = await askMoveForm(p); if (v) famOp('move', p.id, v, 'Sent for approval'); }
    else if (act === 'nok') { if (await askSure('Make ' + p.name + ' the next of kin?', 'Make next of kin')) famOp('nok', p.id, {}, 'Next of kin changed'); }
    else if (act === 'cell') { const c = await askText('Next of kin cellphone', { label: 'Cellphone number', value: p.cell || '', ok: 'Save number' }); if (c && c !== p.cell) famOp('cell', p.id, { person: { cell: c } }, 'Cellphone saved'); }
    else if (act === 'rm') { const r = await askText('Remove this person', { label: 'Why? (kept on record). If they passed away, do not remove them: use “Report a Death” (the Requests tab) instead.', reasons: 'remove', ok: 'Remove', danger: true }); if (r) famOp('remove', p.id, { reason: r }, 'Removed'); }
  }; });
  // 2.83.0: Top up this payment (topup.js): a different full admin confirms the top-up. 2.93.0: one "Put the amount right" (amountright.js):
  // less in the bank sets it to the bank line's amount, more is a top-up; a different full admin confirms either.
  $('app').querySelectorAll('[data-topup]').forEach((b) => { b.onclick = () => amountRightAsk(b.dataset.topup, again); });
  // 2.128.0: a payment rejected before reasons were kept: a full admin says why afterwards (adminPaymentWhy). Nothing else about it changes.
  $('app').querySelectorAll('[data-addwhy]').forEach((b) => { b.onclick = async () => {
    const no = b.dataset.addwhy, got = await askReject(no, { later: true });
    if (got) run('adminPaymentWhy', { no, ...got }, 'Saving…').then(() => { toast(`The reason of ${no} is saved.`, 'done'); again(); }, (e) => toast(e));
  }; });
  $('app').querySelectorAll('[data-putback]').forEach((b) => { b.onclick = async () => {
    const r = await askText('Put this person back on the list', { label: 'Why? (kept on record; a different full admin approves it)', reasons: 'putBack', ok: 'Send for approval' });
    if (r) famOp('putback', b.dataset.putback, { reason: r }, 'Sent for approval');
  }; });
  const RELS = ['Spouse', 'Child', 'Stepchild', 'Parent', 'Sibling', 'Grandchild', 'Cousin', 'Other'];
  let apN = 0;
  const addRow = () => {
    apN += 1; const i = apN;
    const d = document.createElement('div'); d.className = 'card aprow'; d.dataset.i = i;
    d.innerHTML = `<label for="apn${i}">Name(s)</label><input id="apn${i}" autocomplete="off"><label for="aps${i}">Surname</label><input id="aps${i}" autocomplete="off" value="${esc(m.surname || '')}"><label for="apr${i}">Relationship</label><input id="apr${i}" list="aprl" placeholder="e.g. Son, Mother, Cousin" autocomplete="off"><label class="check"><input type="checkbox" id="apk${i}"><span>Next of kin</span></label><div id="apc${i}w" hidden><label for="apc${i}">Next of kin cellphone</label><input id="apc${i}" type="tel" inputmode="tel" placeholder="e.g. 0821234567" autocomplete="off"></div>${waitOn(S.soc) ? `<label for="apb${i}">Date of birth (only for a baby)</label><input id="apb${i}" type="date" max="${new Date(Date.now() + 2 * 36e5).toISOString().slice(0, 10)}"><label class="check"><input type="checkbox" id="apbs${i}"><span>I saw the birth certificate. It shows this member as a parent (no waiting period if added within ${NEWBORN_DAYS} days of birth).</span></label>` : ''}${askFields(i)}${i > 1 ? `<button class="mini alt" type="button" data-aprm="${i}">Remove this block</button>` : ''}`;
    $('ap-rows').appendChild(d);
    askWire(i);
    $('apk' + i).onchange = () => { $('apc' + i + 'w').hidden = !$('apk' + i).checked; };
    const rm = d.querySelector('[data-aprm]'); if (rm) rm.onclick = () => d.remove();
  };
  if ($('ap-rows') && placesLeft) { const dl = document.createElement('datalist'); dl.id = 'aprl'; dl.innerHTML = RELS.map((r) => `<option value="${r}">`).join(''); $('ap-rows').before(dl); addRow(); $('ap-more').onclick = () => { addRow(); const l = $('ap-rows').lastElementChild; l.querySelector('input').focus(); if ($('ap-rows').children.length >= placesLeft) $('ap-more').classList.add('hide'); }; if (placesLeft <= 1) $('ap-more').classList.add('hide'); }
  if ($('ap-go')) $('ap-go').onclick = () => {
    const born = (i) => ($('apb' + i) && $('apb' + i).value ? { born: $('apb' + i).value, bornSeen: $('apbs' + i).checked } : {});
    const people = [...document.querySelectorAll('.aprow')].map((d) => { const i = d.dataset.i; return { name: $('apn' + i).value, surname: $('aps' + i).value, relationship: $('apr' + i).value, role: $('apk' + i).checked ? 'next-of-kin' : 'dependent', cell: $('apk' + i).checked ? $('apc' + i).value : '', ...born(i), ...askedVals(i) }; })
      .filter((p) => p.name.trim() || p.relationship.trim());
    if (!people.length) return toast('Fill in at least one person.', 'hint');
    if (people.length > placesLeft) return toast(`Only ${placesLeft} ${placesLeft === 1 ? 'place is' : 'places are'} left on this list.`, 'hint');
    if (people.some((p) => p.bornSeen && !parentRel(p.relationship))) toast('A baby with a grandparent, aunt or anyone but a parent waits like everyone.', 'hint');
    run('adminFamily', { bp, op: 'addMany', persons: people, ...($('ap-why') && $('ap-why').value.trim() ? { reason: $('ap-why').value.trim() } : {}) }, 'Saving…').then((r) => { toast(r.note, 'sent'); again(); }, (e) => toast(e));
  };
  if (!full()) return;
  // An undone payment goes back to Payments to check: a different admin confirms it, and only then does its money count again.
  // 2.93.0: one "Bring it back" (bringback.js): Re-open, or Restore for one undone as a double; the rules of both are the server's.
  $('app').querySelectorAll('[data-back]').forEach((b) => { b.onclick = () => bringBack(pays.find((p) => p.no === b.dataset.back), again); });
  // 2.82.0: withdraw a payment this admin recorded, still waiting for its first check.
  if (superAdmin()) superWire(bp, pays, again, m);
  const rf = $('rec-fold');
  // 2.124.0: Record Payment (under the name card) opens the form, and closing the form puts it away.
  const recOpen = () => { if (!rf) return; rf.hidden = false; rf.open = true; rf.scrollIntoView({ behavior: 'smooth', block: 'start' }); rf.querySelector('summary').focus({ preventScroll: true }); };
  if ($('rec-go')) $('rec-go').onclick = () => { if (rf.open) rf.open = false; else recOpen(); };
  if (rf) rf.ontoggle = () => {
    // Closed from the form itself: the focus goes back to the button that opened it, not to the top of the page.
    if (!rf.open && page.isConnected && (rf.contains(document.activeElement) || document.activeElement === document.body)) $('rec-go').focus();
    rf.hidden = !rf.open; $('rec-go').setAttribute('aria-expanded', String(rf.open)); if (rf.open && !rf.dataset.on) { rf.dataset.on = '1'; recordForm($('rec-box'), { bp, save: (d) => run('adminRecordCash', d, 'Saving…'), done: (r) => { toast(`${r.payNo} saved. Another admin (not you) confirms it.`, 'sent'); setTimeout(again, 1500); } }, recDeps); }
  };
  /* Credit (correct): taking credit off only. Money that came in is recorded as a payment (the button opens Record a payment). */
  const crHave = Number(m.credit || 0);
  $('cr-go').disabled = crHave < 1;
  $('cr-h').textContent = crHave < 1 ? 'This member has no credit to take off.' : `Current credit: ${R(crHave)}. You can take off up to ${R(crHave)}.`;
  $('cr-a').value = String(Math.min(75, Math.max(crHave, 0)) || '');
  $('cr-pay').onclick = recOpen;
  // 2.55.1: Check first (nothing saved), then it is sent for approval with why; a different full admin approves it in To do.
  $('cr-go').onclick = async () => {
    const d = { bp, amount: Number($('cr-d').value) * Math.abs(Number($('cr-a').value)), reason: $('cr-r').value, ref: $('cr-f').value };
    let c; try { c = (await run('adminAddCredit', { ...d, dryRun: true }, 'Checking…')).dry; } catch (e) { return toast(e); }
    if (!(await askSure(`Take ${R(c.amount)} off ${c.bp}'s credit (${R(c.credit)} now, ${R(c.after)} after)? A different full admin approves it first.`, 'Send for approval'))) return;
    run('adminAddCredit', d, 'Sending…').then((r) => { if (!sentToSecond(r)) toast(`${r.no}: done.`, 'done'); again(); }, (e) => toast(e));
  };
  if ($('id-go')) $('id-go').onclick = () => run('adminMember', { bp, op: 'idnumber', data: { idNumber: $('id-n').value } }, 'Saving…').then((r) => { toast(r.same && r.same.length ? `Saved. The same ID number is on ${r.same.join(', ')}: check before going on.` : r.leftOwing && r.leftOwing.length ? `Saved. The same ID number is on ${r.leftOwing[0].bp}, who left owing ${R(r.leftOwing[0].amount)}: they should come back there (Bring back) and pay it.` : 'Saved', 'done'); again(); }, (e) => toast(e));
  if ($('id-rm')) $('id-rm').onclick = () => twoStep($('id-rm'), () => run('adminMember', { bp, op: 'idnumber', data: { idNumber: '' } }, 'Removing…').then(() => { toast('Removed', 'done'); again(); }, (e) => toast(e)));
  if ($('rf-go')) $('rf-go').onclick = () => run('adminRefundPrepare', { bp, account: $('rf-a').value }, 'Saving…').then(() => { S.extra = null; toast(aloneNow() ? 'Filled in. Pay it at the bank, then record the reference here.' : 'Filled in. A different full admin pays it and records the reference.', aloneNow() ? 'done' : 'sent'); again(); }, (e) => toast(e));
  if ($('rf-paid')) $('rf-paid').onclick = () => run('adminRefundPaid', { bp, bankRef: $('rf-r').value }, 'Saving…').then(() => { S.extra = null; toast('Recorded: the credit is given back.', 'done'); again(); }, (e) => toast(e));
  // 2.56.1: names and a 10-digit cellphone are checked here first, with the words under the box (the server checks them again).
  $('ed-go').onclick = () => pageCheck([['ed-n', 'text', 'Type the name.'], ['ed-s', 'text', 'Type the surname.'], ['ed-c', 'cell']]) && run('adminMember', { bp, op: 'details', data: { name: $('ed-n').value, surname: $('ed-s').value, cell: $('ed-c').value } }, 'Saving…').then((r) => { toast(r && r.second ? r.note : 'Saved', r && r.second ? 'sent' : 'done'); again(); }, (e) => toast(e));
  // The main member died: somebody else is reporting, so their own name and number are not filled in (deathform.js reporterBox).
  $('rd-p').onchange = () => {
    const late = $('rd-p').value === 'main' || !!m.mainDeceasedAt;
    for (const [id, own] of [['rd-c', `${m.name} ${m.surname}`], ['rd-cc', m.cell || '']]) $(id).value = reporterBox($(id).value, own, late);
  };
  $('rd-d').max = new Date().toISOString().slice(0, 10);
  $('rd-go').onclick = async () => {
    const f = $('rd-f').files[0];
    if (!$('rd-p').value) return toast('Choose who passed away.', 'hint');
    if (!$('rd-d').value) return toast('Type the date of death.', 'hint');
    if (!f) return toast('Add the death certificate.', 'hint');
    if (!$('rd-ok').checked) return toast('Tick the box to confirm.', 'hint');
    const d = { bp, personId: $('rd-p').value, dateOfDeath: $('rd-d').value, claimant: $('rd-c').value, claimantCell: $('rd-cc').value, consent: true }; // as it is now, before the picture is made ready
    let file; try { file = await fileForUpload(f); } catch (e) { return toast(e); }
    run('adminReportDeath', { ...d, file }, 'Sending…')
      .then((r) => { toast(`${r.requestNo} received for ${nameCase(r.person)}. It is now under To do, in Support.`, 'done'); again(); }, (e) => toast(e));
  };
  // 2.29.0: the one way to give a member a new secret code: they choose it with this link. It goes to the number on file.
  if ($('pl-fold')) payLinkWire(m);
  $('ln-go').onclick = (ev) => twoStep(ev.target, () => run('adminMember', { bp, op: 'link' }, 'Making a link…').then((r) => { mine('ln-out').innerHTML = linkOut({ wa: r.wa, text: r.text }); wireCopy(mine('ln-out')); }, (e) => toast(e)));
  if ($('ac-go')) {
    $('ac-d').value = new Date().toISOString().slice(0, 10);
    $('ac-go').onclick = () => { if (!$('ac-h').value) return toast('Choose how they accepted.', 'hint'); run('adminMember', { bp, op: 'accepted', data: { how: $('ac-h').value, on: $('ac-d').value } }, 'Saving…').then(() => { toast('Acceptance recorded', 'done'); again(); }, (e) => toast(e)); };
  }
  if ($('al-go')) $('al-go').onclick = (ev) => twoStep(ev.target, () => run('adminAllowFamily', { bp }, 'Saving…').then((r) => {
    mine('al-out').innerHTML = `<p class="msg ok">Open until ${esc(fmtDate(r.until))}.</p>${r.wa ? `<a class="btn wa" href="${esc(r.wa)}" target="_blank" rel="noopener">Tell them on WhatsApp</a>` : ''}`;
  }, (e) => toast(e)));
  if ($('act-go')) $('act-go').onclick = (ev) => twoStep(ev.target, () => run('adminMember', { bp, op: 'activate' }, 'Saving…').then(() => { toast('Moved onto the main list', 'done'); again(); }, (e) => toast(e)));
  if ($('bk-go')) $('bk-go').onclick = (ev) => twoStep(ev.target, () => run('adminMember', { bp, op: 'back', data: { reason: $('bk-r').value } }, 'Saving…').then((r) => {
    const owes = (r && r.owes) || [];
    toast((owes.length ? `Back on the main list. Owes ${owes.map((c) => c.id).join(', ')} (${R(owes.reduce((t, c) => t + c.amount, 0))}).` : 'Back on the main list.') + (r && r.from ? ` The whole family is supported from ${fmtDate(r.from)}.` : ''), 'done');
    again();
  }, (e) => toast(e)));
  // 2.56.1: the reason first, before the button is armed for its second tap.
  if ($('lf-go')) $('lf-go').onclick = (ev) => pageCheck([['lf-r', 'reason', 'Choose why they left, or type it.']]) && twoStep(ev.target, () => run('adminMember', { bp, op: 'left', data: { reason: $('lf-r').value } }, 'Saving…').then(() => { toast('Marked as left', 'done'); again(); }, (e) => toast(e)));
}

/* ---------- download for Excel, and send reminders one after another ---------- */
export function downloadCsv(name, head, rows) {
  const q = (v) => { const s = String(v ?? ''); return /[",\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const text = '\ufeff' + [head, ...rows].map((r) => r.map(q).join(',')).join('\r\n'); // BOM so Excel reads the names correctly
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  a.download = name.replace(/[^\w .-]/g, '') + ' ' + new Date().toISOString().slice(0, 10) + '.csv';
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  toast('Downloaded. It opens in Excel or Google Sheets.', 'done');
}
export const rosterRows = (L) => L.map((e) => [e.bp, e.n, e.s, e.c, e.st, e.g || '', e.fee === 'paid' ? 'Paid' : 'Not paid', e.fam || 0, e.fa ? 'Yes' : 'No', e.hold ? 'Yes' : 'No']);
export const ROSTER_HEAD = ['BP number', 'Name', 'Surname', 'Cellphone', 'Status', 'Group', 'Joining fee', 'Family people', 'Fully active', 'On hold'];
/** The reminders bar of remindQueue, taken away (2.72.2: when the admin opens another screen, it no longer stays on top of it). */
export function endQueue() { const q = $('rq'); if (q) q.remove(); }
/** Opens WhatsApp for each person in turn: tap Send, come back, tap Next. Opening another screen ends it (app.js navTo, endQueue). */
export function remindQueue(list, msg, onSent) {
  const q = list.filter((e) => wa(e.c, '')); let i = 0;
  const bar = document.createElement('div'); bar.id = 'rq'; bar.className = 'card';
  const paint = () => {
    const e = q[i];
    if (!e) { bar.innerHTML = '<p><b>All done.</b> Everyone on this list has been reminded.</p><button class="btn alt" type="button" id="rq-x">Close</button>'; bar.querySelector('#rq-x').onclick = () => bar.remove(); return; }
    bar.innerHTML = `<div class="rqh"><b>Reminders</b><span class="muted">${i + 1} of ${q.length}</span></div><div class="bar"><i style="width:${Math.round(100 * i / q.length)}%"></i></div>
      <p style="margin:12px 0 0"><b>${esc(e.bp)}</b> · ${esc(e.n)} ${esc(e.s)}</p>
      <a class="btn wa" id="rq-go" href="${esc(wa(e.c, msg(e)))}" target="_blank" rel="noopener">Send on WhatsApp</a>
      <div class="row"><button class="btn alt" type="button" id="rq-skip">Skip</button><button class="btn alt" type="button" id="rq-stop">Stop</button></div>`;
    bar.querySelector('#rq-go').onclick = () => { if (onSent) onSent(e); setTimeout(() => { i++; paint(); }, 400); };
    bar.querySelector('#rq-skip').onclick = () => { i++; paint(); };
    bar.querySelector('#rq-stop').onclick = () => bar.remove();
  };
  endQueue();
  document.body.appendChild(bar); paint();
}

/** A proof shared into the app from WhatsApp (kept by the service worker until it is used). True when one was waiting. */
export async function takeShared() {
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
export async function quickView() {
  S.quickDone = S.quickDone || [];
  const known = {}; // members offered on this screen (from the search or the slip), by BP number
  view(`<section>${backMoney()}<h1>Record a payment</h1>
    <div class="card" id="qk-slip"></div>
    <div class="card"><label for="qk-q">Member (BP number, name or cellphone)</label><input id="qk-q" autocomplete="off" placeholder="e.g. 252 or Nombela"><div id="qk-list"></div><div id="qk-form"></div></div>
    <div id="qk-skip"></div>${waitSlot()}
    <div id="qk-done">${S.quickDone.length ? `<h2 class="sec">Recorded now <small>${S.quickDone.length}</small></h2><div class="card aplist">${S.quickDone.map(moneyRow).join('')}</div>` : ''}</div>
    <details class="card fold" id="qk-how"><summary><h2>How this works</h2></summary><p>For members who send you their proof of payment on WhatsApp. The app reads the amount, date and name on the slip, and suggests the member. Check, save, then do the next one.</p><p>You can also share the slip from WhatsApp into this app. It is read on this phone; only the words on it are sent to find the member, and they are not kept.</p><p>Admin not in WhatsApp's Share list (Huawei, iPhone)? Save the slip from WhatsApp (open it, then ⋮ and Save; on an iPhone, Share and Save Image), then choose it here.</p></details></section>`);
  const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  let seq = 0, timer = 0;
  const search = async () => {
    const q = $('qk-q').value.trim(), mine = ++seq;
    if (norm(q).length < 2) { $('qk-list').innerHTML = ''; return; }
    let hits;
    try { hits = (await roster('quick', { q })).list; } catch (e) { if (mine === seq) readFailed($('qk-list'), e, search); return; }
    if (mine !== seq || !$('qk-list')) return;
    hits.forEach((e) => { known[e.bp] = e; });
    $('qk-list').innerHTML = hits.length ? hits.map((e) => `<button class="item" type="button" data-qk="${esc(e.bp)}"><span class="nm">${esc(e.n)} ${esc(e.s)}</span><span class="sub">${esc(e.bp)}</span></button>`).join('') : '<p class="muted">No member found.</p>';
  };
  /** What was read from the slip, as one line for the form ("R500 · 3 Dec 2026 · reference Ellen T"). */
  const seenText = (f) => [f.amounts.length ? f.amounts.map((a) => R(a)).join(' or ') : '', f.dates[0] ? fmtDate(f.dates[0]) : '', f.ref ? `reference "${f.ref}"` : ''].filter(Boolean).join(' · ');
  const openForm = (bp) => {
    const e = known[bp]; if (!e) return;
    $('qk-list').innerHTML = ''; $('qk-q').value = `${e.bp} · ${e.n} ${e.s}`;
    const rd = S.slipRead && !S.slipRead.error ? S.slipRead : null, f = rd && rd.facts;
    if (S.shared) { S.slipBp = e.bp; slipBox(); }
    recordForm($('qk-form'), { bp: e.bp, shared: S.shared, prefill: f ? { amount: f.amounts[0], date: f.dates[0], amounts: f.amounts, dates: f.dates, seen: seenText(f) || 'nothing clear' } : null,
      saveLabel: 'Save and do the next one', save: (d) => run('adminRecordCash', d, 'Saving…'),
      done: (r, d) => {
        // What was read is kept on the payment, as "Read the proof" does: the reference and time help the money check.
        if (f && r.payNo) runBg('adminSaveProofFacts', { no: r.payNo, facts: proofFacts(f) }, (x) => { const m = [sameSlipMsg(r.payNo, x), ...((x && x.flags) || [])].filter(Boolean).join('; '); if (m) toast(m, 'problem'); });
        S.quickDone.unshift({ title: `${e.n} ${e.s}`, amount: R(d.amount), sub: `${r.payNo} · ${e.bp}` }); S.shared = null; S.slipRead = null; S.slipBp = null;
        toast(`${r.payNo} saved. Another admin (not you) confirms it.`, 'sent'); quickView();
      } }, recDeps);
    $('qk-form').scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const slipBox = async () => {
    const box = $('qk-slip'); if (!box) return;
    if ($('qk-skip')) $('qk-skip').innerHTML = '';
    if (!S.shared) {
      const missed = S.shareMissed; S.shareMissed = false;
      box.innerHTML = `${missed ? '<p class="msg warn" role="alert">The slip did not come through from WhatsApp. Share it again, or save it from WhatsApp (open it, then ⋮ and Save) and choose it here.</p>' : ''}<h2>Start from the slip</h2><label for="qk-f">Proof of payment (photo, screenshot or PDF)</label><input id="qk-f" type="file" accept="image/*,application/pdf">`;
      $('qk-f').onchange = () => { const f = $('qk-f').files[0]; if (f) { S.shared = f; S.slipRead = null; S.slipBp = null; slipBox(); } };
      return;
    }
    const isImg = /^image\//.test(S.shared.type || '');
    if (S.slipUrl && S.slipFor !== S.shared) { URL.revokeObjectURL(S.slipUrl); S.slipUrl = null; }
    if (isImg && !S.slipUrl) { S.slipUrl = URL.createObjectURL(S.shared); S.slipFor = S.shared; }
    const pic = isImg ? `<img class="qk-pic" src="${esc(S.slipUrl)}" alt="The slip">` : `<p class="muted">${esc(S.shared.name)}</p>`;
    // 2.56.1 (item 13 of the admin review): "Close this slip" sat between the slip and the form, and threw the slip away. Now a
    // quiet link under the form, with its name saying what it does.
    const closeBtn = '<p class="qk-skip"><button class="lnk" type="button" id="qk-x">Not a payment: skip this slip</button></p><p class="muted">For a slip that is not a payment to the society, or not from one of our members. Nothing is saved.</p>';
    if (!S.slipRead) {
      box.innerHTML = `<h2>The slip</h2>${pic}<p class="muted" role="status">Reading the slip… (the first time takes longer)</p>`;
      const file = S.shared;
      try {
        const text = await proofText(file, /\.pdf$/i.test(file.name || ''));
        if (S.shared !== file) return;
        const who = await roster('slip', { text }); // the server finds the member from the words (the member list stays there)
        if (S.shared !== file) return;
        S.slipRead = { facts: { ...factsFrom(text), edited: editedNote() }, ...who };
      } catch (e) { if (S.shared !== file) return; S.slipRead = { error: true, facts: null, list: [] }; }
      return slipBox();
    }
    const rd = S.slipRead, f = rd.facts, picked = S.slipBp;
    rd.list.forEach((x) => { known[x.bp] = x; });
    const who = rd.list.map((x) => { const e = x;
      return `<div class="urow qk-sug"><span><b>${esc(e.n)} ${esc(e.s)}</b><br><span class="muted">${esc(x.bp)} · ${esc(x.why)}${e.st === 'waiting' ? ' · waiting list' : ''}</span></span><button class="mini" type="button" data-qkyes="${esc(x.bp)}">Yes</button></div>`; }).join('');
    box.innerHTML = `<h2>The slip</h2>${pic}
      ${rd.error ? '<p class="msg warn">Could not read this slip. Look at it yourself and search for the member below.</p>'
        : `<p>${seenText(f) ? `Read: <b>${esc(seenText(f))}</b>` : 'No amount, date or reference could be read.'}</p>`}
      ${picked ? `<p class="msg ok">Recording it for ${esc(picked)} below.</p>` : rd.list.length ? `<h3>Is this the same person?</h3>${who}<p class="muted">Not them? Search for the member below.</p>`
        : rd.error ? '' : '<p class="msg warn">No member\'s BP number, cellphone or name was found on the slip. Search for the member below, or skip the slip (at the end).</p>'}`;
    $('qk-skip').innerHTML = closeBtn;
    box.querySelectorAll('[data-qkyes]').forEach((b) => { b.onclick = () => openForm(b.dataset.qkyes); });
    // The reference on the slip (often the BP number or the member's name) goes into the search, so the member is one tap away.
    const refQ = f && ((f.refs || [])[0] || f.ref);
    if (!picked && refQ && !rd.refUsed && $('qk-q') && !$('qk-q').value.trim()) { rd.refUsed = true; $('qk-q').value = refQ; search(); }
    $('qk-x').onclick = () => { S.shared = null; S.slipRead = null; S.slipBp = null; quickView(); };
  };
  $('qk-q').oninput = () => { clearTimeout(timer); timer = setTimeout(search, 250); };
  $('qk-list').onclick = (ev) => { const b = ev.target.closest('[data-qk]'); if (b) openForm(b.dataset.qk); };
  slipBox();
  if (!S.shared) $('qk-q').focus();
}

/** Giving back the credit of a member who left: one full admin fills it in, a different one pays it and types the reference. 2.89.0: a
 * super admin who confirms alone now (state.js aloneNow) may pay the one they filled in, never for their own membership (the server). */
function refundHtml(m) {
  const r = m.refund;
  // 2.57.2: what they still owed when they left is kept back from the credit (the server's refundSplit); only the rest goes.
  const keptHtml = r && Number(r.kept) > 0 ? `<br><span class="muted">${R(r.kept)} kept back for what they owed when they left</span>` : '';
  if (r && r.paidAt) return `<div class="fin"><h2 class="fsec">Credit Given Back</h2><div class="card"><p>${R(r.amount)} to ${esc(r.account)}, ref ${esc(r.bankRef)}${keptHtml}<br><span class="muted">Filled in by ${esc(r.preparedBy)}, paid by ${esc(r.paidBy)}, ${esc(fmtDate(r.paidAt))}</span></p></div></div>`;
  // 2.55.2: what they were kept owing from closed contributions, for the admin who fills it in and the one who pays it.
  const owes = refundOwes(m), owesHtml = owes ? `<p class="msg warn">${esc(owes)}</p>` : '';
  if (r) {
    const own = r.preparedByEmail === S.me.email, mine = own && !aloneNow();
    return `<div class="fin"><h2 class="fsec">Give Back Credit</h2><div class="card"><p><b>${R(r.amount)}</b> to ${esc(r.account)}${keptHtml}<br><span class="muted">Filled in by ${esc(r.preparedBy)}, ${esc(fmtDate(r.at))}</span></p>${owesHtml}
      ${mine ? '<p class="muted">A different full admin pays it at the bank and records the reference.</p>' : `${own ? '<p class="msg infonote">You filled this in, and record it alone. It is kept in the log as confirmed alone by a super admin.</p>' : ''}<label for="rf-r">Bank payment reference</label><input id="rf-r" autocomplete="off"><button class="btn" type="button" id="rf-paid">I Paid It</button>`}</div></div>`;
  }
  return `<div class="fin"><h2 class="fsec">Give Back Credit</h2><div class="card"><p>${esc(first(m.name))} left with <b>${R(m.credit)}</b> credit (money paid ahead).</p>${owesHtml}
    <label for="rf-a">Name, bank and account number to pay</label><input id="rf-a" autocomplete="off" placeholder="e.g. N Dube, Capitec, 1234567890"><p class="muted">What they still owed when they left is kept back; the rest is given back. ${aloneNow() ? 'You, or a different full admin, then pay it and record the reference.' : 'A different full admin then pays it and records the reference.'} The credit comes off and the payment shows in the money ledger.</p>
    <button class="btn" type="button" id="rf-go">Fill In the Refund</button></div></div>`;
}

/**
 * 2.81.0 (the owner, 24 Dec 2026): Their own pay link on a member's page (paylink.js; full admins, active members). Whether one works
 * now is asked when the fold opens; Make sends a new one (the old one stops), Stop takes it away at once. Both are in the activity log.
 */
function payLinkWire(m) {
  const now = $('pl-now'), out = $('pl-out'), fold = $('pl-fold'), bp = m.bp; // this member's own, also when the answer is late
  const say = (l) => { now.textContent = l && l.until > Date.now() ? `A link works until ${fmtDate(new Date(l.until))}.` : 'No link works now.'; };
  fold.addEventListener('toggle', () => { if (fold.open) run('adminPayLink', { op: 'status', bp }, false).then(say, () => {}); });
  $('pl-go').onclick = () => run('adminPayLink', { op: 'make', bp }, 'Making a link…').then((l) => {
    S.payLinks[bp] = l; say(l);
    const text = payLinkMsg(S.soc, { n: m.name, bp }, l);
    out.innerHTML = linkOut({ wa: wa(m.cell, text), text }); wireCopy(out);
  }, (e) => toast(e));
  $('pl-stop').onclick = (ev) => twoStep(ev.target, () => run('adminPayLink', { op: 'stop', bp }, 'Saving…').then((r) => {
    delete S.payLinks[bp]; say(null); out.innerHTML = '';
    toast(r.stopped ? 'Stopped: their pay link does not work any more.' : 'They had no pay link that works.', r.stopped ? 'done' : 'hint');
  }, (e) => toast(e)));
}

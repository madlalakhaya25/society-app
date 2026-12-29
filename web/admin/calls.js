// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Money (2.10.0, the Money button): Families to pay (2.32.0: the approved support requests, todo.js toPayView), the contributions
// open now with their progress bar (the card that was on Home), then the three money tools (Record a payment, Check the bank
// statement, Money ledger), money paid ahead, today and the closed contributions in one fold. Also the activity log, Add a member
// and Admins.
// 2.90.0: the Money tab is in four parts (moneytab.js has its rows and tiles): Money in, Families, Bank and fixes, Books. An open
// contribution is one row that opens to the card it always was, with its bead cloth; Fix the money moved here from More.
import { db, collection, query, where, orderBy, limit, getDocs, admin } from './backend.js';
import { esc, fmtDate, fmtWhen, R, wa, nameCase, first } from './format.js';
import { $, sp, S, full, superAdmin } from './state.js';
import { kv, shareWa, afterMsg, callRemindMsg, groupMsg, busy, roster, toast, run, view, backMore, backFind, empty, twoStep, loadTodo, linkOut, wireCopy, pageCheck, loadExtras, stillHere, notLoaded } from './shell.js';
import { addMemberAsk, adminWord, deputyStep, removedLabel, awayUntil, saToday, awayLast, AWAY_MAX_DAYS } from './adminux.js';
import { ring, rowsNow, loadApprovals, approvalTabs, approvalsSub } from './todo.js';
import { bankSides, loadBankSides, loadMoneyCheck, moneyLine, shownCheck } from './nightcheck.js';
import { listRow, tile, foldTile, callRow, bankSub, checksSub } from './moneytab.js';
import { approvers } from './todoitems.js';
import { thanksReady, HOLD_DAYS } from './parts.js';
import { icon } from './ui.js';
import { beadCount, clothSvg } from './beads.js';
import { stoppedCard } from './callstop.js';
import { downloadCsv, ROSTER_HEAD, rosterRows } from './members.js';
import { toPayCount, waitsInLine, LOG_KINDS, logMatches, bpOf } from './adminnav.js';

/* ---------- contributions: who has contributed, money paid ahead, today ---------- */
export const plural = (n, one, many) => `${n} ${n === 1 ? one : (many || one + 's')}`;
// mark: a drawn icon's name (check, open, plus, minus), shown in front of the line (2.14.0: no typed symbols).
const cline = (mark, text, amount, note) => `<div class="cl"><span class="ci">${mark === 'minus' ? icon('minus') : icon(mark)}</span><span class="ct">${text}${note ? `<small>${note}</small>` : ''}</span><b>${amount}</b></div>`;
export const person = (h, extra) => `<div class="urow"><button class="item" type="button" data-bp="${esc(h.bp)}"><span class="nm">${esc(h.bp)} · ${esc(h.name)}</span><span class="muted">${extra}</span></button></div>`;

/**
 * 2.57.2: the collected figure kept on a paid contribution is how it stood when the family was paid; members who paid later are in
 * the live figure above, not in it. Labelled so, so the two are never read as one number that changed. null when none was kept.
 */
export const snapRow = (c) => (c && Number(c.collected) > 0
  ? [c.finalEarly ? 'Collected when it was closed' : 'Collected when the family was paid', `${R(c.collected)}${Number(c.contributors) > 0 ? ` from ${c.contributors} members` : ''}`] : null);
/**
 * Paid in parts (2.20.0), before the final part: what the family has received so far. The thank-you note and picture wait for the
 * final part (thanksReady), and the progress always counts everything collected: a part is never taken off it.
 */
function partsLine(c) {
  if (!(Number(c.paidSoFar) > 0) || thanksReady(c)) return '';
  const n = Number(c.partsPaid || 0);
  return `${kv([['Paid to the family so far', `${R(c.paidSoFar)}${n ? ` in ${plural(n, 'part')}` : ''}${c.lastPartAt ? `, last on ${fmtDate(c.lastPartAt)}` : ''}`]])}
    <p class="muted">The thank-you note and picture can be made after the final part. Each part's proof is added on the request under To do.</p>`;
}
/**
 * 2.20.1: an amount held back when collection ended, until it is released to the family (on the request, under To do). The
 * thank-you does not wait for it; the total above grows when it is released.
 */
function heldLine(c) {
  const h = c.heldBack;
  if (!h || !(Number(h.amount) > 0)) return '';
  if (h.released) return Number(h.released.amount) > 0 ? `<p class="muted">Includes ${R(h.released.amount)} held back at the end and released on ${fmtDate(h.released.at)}.</p>` : '';
  return `<p class="muted">${R(h.amount)} is held back for ${HOLD_DAYS} days after collection ended, in case a payment is undone. It is then released to the family (the request, under To do).</p>`;
}
/** 2.120.0: the family took an earlier payment as its last one (finalearly.js). */
export const finalLine = () => '<p class="muted">This was the final payment, as agreed with the family. What was not paid out stays with the society fund. What members pay after it goes to the members who helped first, then to the fund.</p>';
/** 2.79.0: the bead cloth of an open contribution: one bead for each contribution collected, full at the limit (beads.js). */
function clothBlock(c, collected) {
  const limit = Number(S.soc.payout || 15000), b = beadCount(collected, limit, c.amount);
  return `${clothSvg(b.total, b.filled)}<p class="cltot"><b>${R(collected)}</b> collected</p>
      <p class="muted clnote">One bead is ${R(c.amount)}. Full at ${R(limit)}.${c.due ? `<br>Due ${esc(fmtWhen(c.due))}` : ''}</p>`;
}
/** Who paid a contribution, in members: themselves, from money paid ahead, and who still has to. */
function tally(x, owe, liableN) {
  const paidSelf = x ? x.paidLiable : liableN - owe.length, fromAhead = x ? x.creditLiable : 0;
  return { paidSelf, fromAhead, still: owe.length, done: paidSelf + fromAhead, total: x ? x.liable : liableN };
}
/** One contribution: who owes it, who has contributed (paid themselves or from money paid ahead) and who still has to pay.
 *  beads: every open contribution is drawn with its own bead cloth (2.81.1, the owner: the cloth on each open one, not only the first). */
function callCard(c, x, owe, liableN, beads) {
  if (c.stopped) return stoppedCard(c); // 2.76.0: stopped by two full admins: nobody owes it, no progress and no thank-you
  const { paidSelf, fromAhead, still, done, total } = tally(x, owe, liableN);
  const pct = total ? Math.round(100 * done / total) : 0;
  const noProof = c.paidAmount && !c.payoutProof; // the family was paid, the proof is not in yet
  // An open contribution: the progress card (it was on Home) with one main button (2.49.0: Remind today; Share for a limited admin),
  // and the rest under More: who still owes, sharing, Excel, the picture and closing it.
  // A closed one: a fold with the ring, as before.
  const shareBtn = `<a class="btn wa" href="${esc(shareWa(groupMsg(c)))}" target="_blank" rel="noopener">Share with the members' group</a>`;
  const top = c.open
    ? `<div class="card curcall"><span class="cch">${esc(c.id)} · for the late ${esc(nameCase(c.person))}</span>
      <span class="ccn"><b>${done} of ${total}</b> members have contributed · <b>${still}</b> still to pay</span>
      ${beads ? clothBlock(c, done * c.amount) : `<span class="bar"><i style="width:${pct}%"></i></span>
      <p class="muted clnote">${R(done * c.amount)} of ${R(total * c.amount)}${c.due ? ` · due ${esc(fmtWhen(c.due))}` : ''}</p>`}
      ${noProof ? `<p class="msg warn">${c.paidVia ? `The family was paid through ${esc(c.paidVia.name)}: their proof is still missing.` : 'The family was paid: add the bank\'s proof.'}</p>` : ''}
      ${full() ? `<button class="btn" type="button" data-go="todo" data-tab="remind">Remind today${icon('chev', 'i ich')}</button>` : shareBtn}
      <details class="ccmore"><summary class="btn alt">More</summary>
        <details class="card fold"><summary><h2>See who still owes</h2></summary>`
    : `<details class="card fold"><summary><span class="fold-t"><h2>${esc(c.id)} · ${esc(nameCase(c.person))}</h2> <span class="chip ${noProof ? 'warn' : 'ok'}" data-desc>${noProof ? 'No proof yet' : 'Closed'}</span></span></summary>
      <div class="ring-row">${ring(pct)}<div><div class="big">${done} <small>of ${total} members have contributed</small></div><div class="muted">${R(done * c.amount)} of ${R(total * c.amount)}</div></div></div>`;
  return `${top}
      <div class="clist">
        ${cline('check', `${plural(paidSelf, 'member')} paid themselves`, R(paidSelf * c.amount))}
        ${x ? cline('check', `${plural(fromAhead, 'member')} paid from money they had paid ahead`, R(fromAhead * c.amount)) : ''}
        ${c.open ? cline('open', `${plural(still, 'member')} still to pay`, R(still * c.amount)) : ''}
        ${x && x.others ? cline('plus', `${plural(x.others, 'member')} who ${x.others === 1 ? 'has' : 'have'} not paid the joining fee also paid`, R(x.others * c.amount)) : ''}
      </div>
      <p class="muted">Only active members who have paid the joining fee owe it (also those who joined after ${esc(c.id)} opened, but not those who joined after it was due): ${total} members.</p>
      ${!c.open && ((c.keptOwing || []).length || (c.removedAtClose || []).length) ? (() => {
        const still = ((S.callFig || {})[c.id] || {}).kept || []; // kept owing at closing and not paid yet (from the server)
        return `<p><b>At closing:</b> ${plural((c.keptOwing || []).length, 'member')} kept owing${(c.removedAtClose || []).length ? `, ${removedLabel(c.removedAtClose.length)}` : ''}.</p>
          ${still.length ? `<h3>Still owing ${esc(c.id)} (${still.length})</h3>${still.slice(0, 400).map((e) => `<div class="urow"><span>${esc(e.bp)} · ${esc(nameCase(`${e.n} ${e.s}`))}${e.hold ? ' · on hold' : ''}</span></div>`).join('')}` : `<p class="msg ok">Everyone kept owing has paid it.</p>`}`;
      })() : ''}
      ${c.paidAmount ? `${kv([[c.paidVia ? 'Paid for the family' : 'Family received', `${R(c.paidAmount)} on ${fmtDate(c.paidAt)}${c.paidVia ? ` (through ${c.paidVia.name})` : ''}`], snapRow(c)].filter(Boolean))}
        ${heldLine(c)}${c.finalEarly ? finalLine() : ''}
        ${c.payoutProof ? `<p class="msg ok">Proof the family was paid · added by ${esc(c.payoutProof.by)}, ${esc(fmtDate(c.payoutProof.at))} <button class="lnk" type="button" data-file="${esc(c.payoutProof.file)}">View</button></p>` : `<p class="msg warn">${c.paidVia ? `Waiting for ${esc(c.paidVia.name)}'s proof that the family was paid.` : 'Add the bank\'s proof that the family was paid.'}</p>`}
        ${full() && c.requestNo && !(S.me.bp && c.bp === S.me.bp) ? `<details class="fold"><summary>${c.payoutProof ? 'Replace the proof' : 'Add the proof the family was paid'}</summary><label for="ppf-${esc(c.id)}">Proof of payment (photo or PDF)</label><input id="ppf-${esc(c.id)}" type="file" accept="image/*,application/pdf"><button class="btn" type="button" data-pproof="${esc(c.requestNo)}" data-pcall="${esc(c.id)}">Save the proof</button></details>` : ''}<a class="btn wa" href="${esc(shareWa(afterMsg(c)))}" target="_blank" rel="noopener">Send the thank-you note to the group</a><button class="btn alt" type="button" data-thanks="${esc(c.id)}">Make a thank-you picture</button>` : partsLine(c)}
      <details><summary>More about ${esc(c.id)}</summary>${kv([['Amount', R(c.amount)], ['Opened', fmtWhen(c.openedAt)], ['Due', fmtWhen(c.due)], ['Request', c.requestNo]])}</details>
      ${c.open ? `<h3>Still to pay (${still})</h3>${owe.slice(0, 400).map((e) => `<div class="urow"><span>${esc(e.bp)} · ${esc(nameCase(`${e.n} ${e.s}`))}${e.hold ? ' · on hold' : ''}${e.sent ? ' · sent, waiting for a check' : ''}${e.dm ? ' · main member passed away' : ''}</span>${!e.sent && !e.dm && wa(e.c, '') ? `<a class="mini ${(c.reminded || {})[e.bp] ? 'done' : ''}" data-remind="${esc(c.id)}|${esc(e.bp)}" target="_blank" rel="noopener" href="${esc(wa(e.c, callRemindMsg(c, e, e.owesCalls)))}">${(c.reminded || {})[e.bp] ? `${icon('check')}Reminded` : 'Remind'}</a>` : ''}</div>`).join('')}
` : ''}</details>${c.open ? `
        ${full() ? shareBtn : ''}
        <button class="btn alt" type="button" data-callcsv="${esc(c.id)}">Download for Excel</button>
        <button class="btn alt" type="button" data-prog="${esc(c.id)}" data-got="${done * c.amount}">Make a progress picture</button>
        <button class="btn bad" type="button" data-close="${esc(c.id)}">Close this contribution</button></details></div>` : ''}`;
}
/** Money members paid ahead: how much is held now, and a short sum showing how it got there. */
function aheadCard(a) {
  const p = a.pot, lv = a.levy, used = a.calls.filter((c) => c.fromCredit > 0);
  return foldTile('ahead', 'Paid ahead', R(p.left), `<p class="lead2"><b>${R(p.left)}</b> is held for ${plural(p.holders, 'member')} to pay future contributions.</p>
      <p class="muted">That pays ${plural(p.whole, 'contribution')} (${R(p.whole * lv)}).${p.rest ? ` ${R(p.rest)} is in amounts too small to pay a contribution yet.` : ''} When a contribution opens, it is paid from this money first.</p>
      <h3>How we got to ${R(p.left)}</h3>
      <div class="clist">
        ${cline('+', 'Paid ahead by members', R(p.receivedMember))}
        ${cline('+', 'Extra credit added by admins', R(p.receivedAdmin), 'when someone paid too much or paid twice')}
        ${p.removed ? cline('minus', 'Taken off by admins', R(p.removed), 'corrections') : ''}
        ${p.helped ? cline('minus', 'Given to help finish for a family', R(p.helped), 'members\' choice') : ''}
        ${p.helpBack ? cline('+', 'Given back after late members paid', R(p.helpBack), 'help to finish') : ''}
        ${p.early ? cline('minus', 'Kept for Help to finish', R(p.early), 'early help, still kept') : ''}
        ${used.map((c) => cline('minus', `Used to pay ${esc(c.id)}`, R(c.usedAmount ?? c.fromCredit * c.amount), plural(c.fromCredit, 'member'))).join('')}
        ${p.leftReturn ? cline('minus', 'To give back to members who left', R(p.leftReturn), plural(p.returning, 'member')) : ''}
        ${cline('=', '<b>Held now</b>', R(p.left))}
      </div>
      ${p.balanced ? '<p class="msg ok">This adds up with what each member holds.</p>' : `<p class="msg err">This does not add up with what each member holds (a difference of ${R(Math.abs(p.creditAll - p.expected))}). Check the members' credit histories.</p>`}
      ${a.holders.length ? `<details><summary>Who has money paid ahead (${a.holders.length})</summary>${a.holders.map((h) => person(h, `${R(h.credit)}${h.whole ? ` · pays ${plural(h.whole, 'contribution')}` : ''}${h.rest ? ` + ${R(h.rest)}` : ''}`)).join('')}</details>` : ''}
      ${a.returning.length ? `<details><summary>To give back to members who left (${a.returning.length})</summary>${a.returning.map((h) => person(h, R(h.credit))).join('')}</details>` : ''}`);
}
/** One line about today. */
function todayLine(a) {
  const t = a.today;
  const parts = [`${plural(t.paidDirect, 'member')} paid a contribution (${R(t.paidDirectAmount)})`];
  if (t.fromAdvance) parts.push(`${plural(t.fromAdvance, 'member')} ${t.fromAdvance === 1 ? 'was' : 'were'} paid from money paid ahead (${R(t.fromAdvanceAmount)})`);
  if (t.newAdvance) parts.push(`${plural(t.newAdvance, 'contribution')} ${t.newAdvance === 1 ? 'was' : 'were'} paid ahead for later (${R(t.newAdvanceAmount)})`);
  return foldTile('today', 'Today', '', `<p><b>${esc(fmtDate(t.date))}</b></p><p>${parts.join('; ')}.</p>`);
}
/**
 * 2.47.0: Boost planning (2.56.1: "How much is short (estimate)", so it is not mixed up with the boost pot or Help to finish), with the open contributions (it was on This week): how far each is from what a family can receive, and an
 * equal share if every active member not on hold gave extra (lib/advance.js boostPlan). Only an estimate: nothing is asked.
 */
function boostCard(b) {
  const short = b && (b.open || []).filter((c) => c.short > 0);
  if (!short || !short.length) return '';
  return foldTile('boost', 'How much is short (estimate)', '', `<p class="muted">What is short of ${R(b.limit)}, shared equally by the ${plural(b.asked, 'active member')} who ${b.asked === 1 ? 'is' : 'are'} not on hold. An estimate for admins only: members have not been asked for anything.</p>
      ${short.map((c) => `<div class="urow"><span><b>${esc(c.id)}</b><br><span class="muted">${R(c.short)} short</span></span><span>${c.share == null ? 'Nobody to ask' : `${R(c.share)} each`}</span></div>`).join('')}`);
}
/** 2.50.0: approved deaths whose contribution waits its turn, first one first (one contribution at a time). */
function lineCard() {
  const at = S.line || {}, list = ((S.todo && S.todo.requests) || []).filter(waitsInLine).sort((a, b) => (at[a.no] || Infinity) - (at[b.no] || Infinity));
  if (!list.length) return '';
  return `<div class="card" id="inline" style="margin-top:14px"><h2 style="margin-top:0">Next in line</h2><p class="muted">Members pay one contribution at a time. Each opens by itself when the one before it has had its 5 days. Then share it with the group.</p>
      ${list.map((x) => `<div class="urow"><span><b>${esc(nameCase(x.person))}</b><br><span class="muted">${esc(x.no)}</span></span><span>${at[x.no] ? `about ${esc(fmtDate(at[x.no]))}` : ''}</span></div>`).join('')}</div>`;
}
/** Money: one place for the money jobs. */
export async function callsView() {
  const here = stillHere();
  busy(true);
  let calls = [], adv = null, dep = null;
  let fig = {};
  try {
    calls = (await getDocs(query(collection(db, sp() + '/calls'), orderBy('openedAt', 'desc'), limit(30)))).docs.map((d) => d.data());
    // Who owes each contribution is worked out on the server (the member list stays there).
    if (calls.length) fig = (await roster('calls', { ids: calls.map((c) => c.id), owing: true })).calls;
  } catch (e) { toast(e); } finally { busy(false); }
  // Full admins: money paid ahead and the bank lines not linked to a member (the number on "Check the bank statement"). 2.32.0:
  // payouts with no proof after 7 days are in To do > Support requests (Family payment proof, 2.34.0); the families to pay are counted from
  // the To do lists (approved requests), read now if they were not read yet.
  if (full()) [adv, dep] = await Promise.all([run('adminAdvanceFigures', {}, false).catch(() => null), run('adminDeposits', {}, false).catch(() => null), S.todo ? null : loadTodo().catch(() => null)]);
  if (!here()) return;
  const toPay = toPayCount(S.todo);
  const oweOf = (c) => (fig[c.id] || {}).owe || [];
  const msOf = (v) => (v && v.toMillis ? v.toMillis() : v ? Date.parse(v) || 0 : 0);
  const openOldest = calls.filter((x) => x.open).sort((a, b) => msOf(a.openedAt) - msOf(b.openedAt));
  S.openOldest = openOldest; S.oweOf = oweOf; S.callList = calls; S.callFig = { ...S.callFig, ...fig };
  const open = calls.filter((c) => c.open), closed = calls.filter((c) => !c.open);
  const card = (c) => callCard(c, adv && adv.calls.find((z) => z.id === c.id), oweOf(c), (fig[c.id] || {}).liable || 0, c.open && !c.stopped);
  const row = (c) => callRow(c, tally(adv && adv.calls.find((z) => z.id === c.id), oweOf(c), (fig[c.id] || {}).liable || 0), card(c), full());
  // "Remind 5": the members on To do's Remind today list now; without a number when there are none, or the list was not read yet.
  const rem = full() && S.todo ? ((rowsNow().find((r) => r.key === 'talk') || {}).parts || {}).remind || 0 : 0; // 2.93.0: Remind today is a part of Talk to them today
  // 2.93.0 (fewer money tools): no "Cash paid in together" tile (no batch was ever made; one payment tied to several bank lines does the
  // same job, in Bank and fixes). Its page (cashbatch.js, view 'cash') and any batch stay readable; nothing was deleted.
  // 2.98.0: each part in a box of its own (.mpart), two beside each other on a laptop (wide.css).
  view(`<section><h1>Money</h1><div class="mparts"><div class="mpart">
    <h2 class="sec">Money in</h2>
    <div class="card mopen">${open.length ? open.map(row).join('') : '<p class="muted">No contribution is open now. One opens when a support request is approved.</p>'}
      <div class="row fin mbtns"><button class="btn sm" type="button" data-go="quick">Record a payment</button><button class="btn alt sm" type="button" data-go="todo" data-tab="remind">${rem ? `Remind ${rem}` : 'Remind'}</button></div></div>
    ${lineCard()}
    <div class="mtiles fin">${tile('payers', 'Who pays for whom')}</div>
    </div><div class="mpart"><h2 class="sec fin">Families</h2><div class="mtiles fin">${tile('topay', 'Families to pay', toPay)}${adv ? aheadCard(adv) : ''}${adv ? boostCard(adv.boost) : ''}</div>
    </div><div class="mpart"><h2 class="sec fin">Bank and app</h2><div class="card mlist fin" id="mbank">${bankRows(null, dep)}</div>
    </div><div class="mpart"><h2 class="sec">Books</h2><div class="mtiles">${full() ? `${tile('ledger', 'Money ledger')}${tile('report', 'By month')}` : ''}${adv ? todayLine(adv) : ''}
      ${closed.length ? foldTile('closedcalls', 'Closed', String(closed.length), closed.map(card).join('')) : ''}</div></div></div></section>`);
  S.cur = 'calls';
  // 2.32.0: no "Remind all" here: "Remind today ›" opens To do > Remind today (day 3 or 4); each "Still to pay" row keeps its Remind.
  $('app').querySelectorAll('[data-callcsv]').forEach((b) => { b.onclick = () => { const c = calls.find((x) => x.id === b.dataset.callcsv); if (c) downloadCsv(`${c.id} still to pay`, ROSTER_HEAD, rosterRows(oweOf(c))); }; });
  // The numbers on Bank and fixes come after the page: the last nightly check and the Approvals counts (both small, kept for 2 minutes).
  if (full()) {
    const check = await loadMoneyCheck(); await loadApprovals(); await loadExtras().catch(() => null); // extras: the payer links Approvals counts too (kept, usually read already)
    const draw = () => { if (S.cur === 'calls' && $('mbank')) $('mbank').innerHTML = bankRows(check, dep); };
    draw();
    if (!bankSides() && await loadBankSides()) draw(); // 2.106.0: the two sides as they are now; the row says the last check's until they are here
  }
}
/**
 * The rows of Bank and fixes: the statement page, Checks (2.92.6: the one entry for the last nightly check, as on To do; it opens Checks
 * on all records at the failing line), Approvals (how many this admin may do) and the reminders.
 */
function bankRows(check, dep) {
  // The quick wins (26 Dec 2026): one name and one number for Approvals, the page's own For me count, as on To do (todo.js approvalTabs).
  const l = check ? moneyLine(shownCheck(check)) : null, c = approvalTabs();
  return listRow('bankgap', 'Bank and app', bankSub(l, dep && dep.open ? dep.open.length : 0, bankSides())) + listRow('fixmoney', 'Checks', checksSub(l), l && l.red ? l.count : 0, l && l.tab ? ` data-tab="${esc(l.tab)}"` : '')
    + listRow('inbox', 'Approvals', c ? approvalsSub(c) : '', c ? c.me : 0) + listRow('reftip', 'Reference reminders');
}
/**
 * The activity log (More > Activity log): the latest 400 lines, and 400 older at a time with "Show older". 2.64.0: filters by who
 * wrote it (an admin, a member themselves, the system or Claude), by kind (payments, holds, families, ...: adminnav.js logKind), by
 * BP number (as a whole word: BP-0012 does not find BP-00123) and by any words. Members' own actions (a payment sent, a pledge, help
 * given, a new secret code) are in it since 2.64.0, written as "Member BP-…".
 */
const LOG_PAGE = 400;
export async function logView() {
  const here = stillHere();
  busy(true);
  let rows = [], more = false;
  const page = async (before) => (await getDocs(query(collection(db, sp() + '/log'), ...(before ? [where('at', '<', { $date: new Date(before).toISOString() })] : []), orderBy('at', 'desc'), limit(LOG_PAGE)))).docs.map((d) => d.data());
  try { rows = await page(); more = rows.length >= LOG_PAGE; } catch (e) { notLoaded(here, e, logView); } finally { busy(false); }
  if (!here()) return;
  view(`<section>${backMore()}<h1>Activity log</h1>
    <div class="card logf"><label for="lg-q">Find</label><input id="lg-q" type="search" placeholder="Payment number or action" autocomplete="off">
    <div class="logrow"><div><label for="lg-bp">BP number</label><input id="lg-bp" inputmode="numeric" placeholder="Like 12" autocomplete="off"></div>
    <div><label for="lg-k">Kind</label><select id="lg-k"><option value="">Everything</option>${LOG_KINDS.map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join('')}</select></div></div>
    <label for="lg-a">Who</label><select id="lg-a"></select>
    <p class="muted" id="lg-n" aria-live="polite"></p></div>
    <div class="card" id="lg-list"></div><button class="btn alt hide" type="button" id="lg-more">Show older</button></section>`);
  S.cur = 'log';
  const who = () => { const a = $('lg-a').value, names = [...new Set(rows.map((r) => r.admin).filter(Boolean))].sort();
    $('lg-a').innerHTML = `<option value="">Everyone</option>${names.map((x) => `<option${x === a ? ' selected' : ''}>${esc(x)}</option>`).join('')}`; };
  const paint = () => {
    const f = { q: $('lg-q').value, admin: $('lg-a').value, kind: $('lg-k').value, bp: $('lg-bp').value.trim() };
    const hit = rows.filter((r) => logMatches(r, f));
    const on = f.q.trim() || f.admin || f.kind || f.bp;
    $('lg-n').textContent = f.bp && !bpOf(f.bp) ? 'Type a BP number, for example 12 or BP-0012.' : on ? `${hit.length} of the latest ${rows.length}` : `The latest ${rows.length}`;
    $('lg-list').innerHTML = hit.map((r) => `<p><b>${esc(fmtWhen(r.at))}</b> · ${esc(r.admin)}: ${esc(r.action)}${r.details ? ' · <span class="muted">' + esc(r.details) + '</span>' : ''}</p>`).join('') || `<p class="muted">${rows.length ? 'Nothing matches.' : 'Nothing yet.'}</p>`;
    $('lg-more').classList.toggle('hide', !more);
  };
  $('lg-more').onclick = async () => {
    const last = rows[rows.length - 1], at = last && last.at && (last.at.toMillis ? last.at.toMillis() : Date.parse(last.at));
    if (!at) return;
    try { const older = await page(at); rows = rows.concat(older); more = older.length >= LOG_PAGE; who(); paint(); } catch (e) { notLoaded(here, e, () => { if ($('lg-more')) $('lg-more').onclick(); }); }
  };
  who();
  ['lg-q', 'lg-bp'].forEach((id) => { $(id).oninput = paint; }); $('lg-a').onchange = paint; $('lg-k').onchange = paint; paint();
}
export function addView() {
  view(`<section>${backFind()}<h1>Add a member</h1><div class="card">
    <label for="nm-n">Name(s)</label><input id="nm-n"><label for="nm-s">Surname</label><input id="nm-s"><label for="nm-c">Cellphone</label><input id="nm-c" inputmode="tel">
    <p class="muted">They join the main list if there is space, otherwise the waiting list. They get a BP number and a sign-in link, with which they choose their own secret code.</p>
    <p class="msg info hide" id="nm-ask" role="status"></p>
    <div class="msg err" id="nm-e" role="alert"></div><button class="btn" type="button" id="nm-go">Add member</button><div id="nm-out"></div></div></section>`);
  // 2.56.1 (items 5 and 6 of the admin review): the boxes are checked here first, with the words under each box; then the name and
  // cellphone are asked once more ("Add Thandi Mokoena, 072 123 4560?"), because the sign-in link goes to that number. A second tap
  // adds them; changing a box asks again.
  const go = $('nm-go'), ask = $('nm-ask');
  const unarm = () => { delete go.dataset.armed; go.textContent = 'Add member'; ask.classList.add('hide'); };
  ['nm-n', 'nm-s', 'nm-c'].forEach((id) => $(id).addEventListener('input', unarm));
  go.onclick = () => {
    $('nm-e').textContent = '';
    if (!pageCheck([['nm-n', 'text', 'Type their name.'], ['nm-s', 'text', 'Type their surname.'], ['nm-c', 'cell']])) return unarm();
    if (!go.dataset.armed) { go.dataset.armed = 1; ask.textContent = addMemberAsk($('nm-n').value, $('nm-s').value, $('nm-c').value); ask.classList.remove('hide'); go.textContent = 'Yes: add them'; return; }
    unarm(); addNow();
  };
  const addNow = () => run('adminAddMember', { name: $('nm-n').value, surname: $('nm-s').value, cell: $('nm-c').value }, 'Saving…').then((r) => {
    const added = `${r.bp} added (${r.status === 'active' ? 'main list' : 'waiting list'}).`;
    // 2.29.0: no secret code: the welcome message has a sign-in link, and they choose their own code with it.
    $('nm-out').innerHTML = r.invite ? linkOut({ wa: r.invite, text: r.text, note: `${added} Send the welcome with their sign-in link.` })
      : `<p class="msg ok">${esc(added)} The member site address is not set, so there is no sign-in link yet.</p>`;
    wireCopy($('nm-out'));
  }, (e) => { $('nm-e').textContent = e.message; });
}
const waitMsg = (r, deputy = false) => `Asked. It takes effect on ${fmtWhen(r.applyAtMs)} unless an admin stops it (shown at the top of To do). ${deputy ? 'Paying families goes on as normal.' : 'Payouts are paused until then.'}`;
export async function adminsView() {
  const here = stillHere();
  busy(true);
  let rows = [];
  try { rows = (await getDocs(collection(db, sp() + '/admins'))).docs.map((d) => d.data()); } catch (e) { notLoaded(here, e, adminsView); } finally { busy(false); }
  if (!here()) return;
  const self = rows.find((a) => a.email === S.me.email); // 2.89.0: my own BP number as it is now (alone.js)
  if (self) { S.me.bp = self.bp || ''; S.me.notMember = !!self.notMember; S.me.super = self.role === 'full' && self.super === true; } // 2.103.0: super, made or stopped as deputy
  // 2.29.0: an admin makes only their own new PIN (signed in with Google, so a stolen PIN cannot make another); the owner resets
  // another admin's PIN with a one-time link that admin uses to choose a new one. Nobody else ever sees a PIN.
  const google = !(admin.session && admin.session.pin);
  const pinBtn = (a) => (a.email === S.me.email ? (google ? `<button class="mini alt" type="button" data-pin="${esc(a.email)}" data-name="${esc(a.name)}">New PIN</button>` : '')
    : S.me.owner ? `<button class="mini alt" type="button" data-pin="${esc(a.email)}" data-name="${esc(a.name)}">Reset PIN</button>` : '');
  // 2.88.9: "(away until …)" next to a full admin a super admin marked away (only here; Approvals shows only the numbers).
  const away = (a) => (a.role === 'full' ? awayUntil(a) : '');
  const backBtn = (a) => (superAdmin() && away(a) ? ` <button class="mini alt" type="button" data-awayback="${esc(a.email)}">Back now</button>` : '');
  // 2.103.0: a deputy (admin.js adminSetDeputy): the owner makes one of the full admins a super admin too (waits 48 hours), or stops it at once.
  const canBe = S.me.owner ? rows.filter((a) => deputyStep(a, S.soc.owners) === 'make') : [];
  const stopBtn = (a) => (S.me.owner && deputyStep(a, S.soc.owners) === 'stop' ? ` <button class="mini alt" type="button" data-undeputy="${esc(a.email)}">Stop being deputy</button>` : '');
  view(`<section>${backMore()}<h1>Admins</h1><div class="card">${rows.map((a) => `<div class="urow"><span><b>${esc(a.name)}</b>${away(a) ? ` <span class="muted">(away until ${esc(fmtDate(`${away(a)}T12:00:00`))})</span>` : ''} · ${esc(a.email)} · ${esc(adminWord(a))}${a.bp ? ` · member ${esc(a.bp)}` : ''}${a.hasPin ? ' · has a PIN' : ''}</span><span>${pinBtn(a)}${backBtn(a)}${stopBtn(a)}${a.email !== S.me.email ? ` <button class="mini alt" type="button" data-rmadm="${esc(a.email)}">Remove</button>` : ''}</span></div>`).join('')}</div>
    <div id="pin-out"></div>
    ${superAdmin() && rows.some((a) => a.role === 'full') ? `<details class="card fold"><summary><h2>Mark an admin away</h2></summary><p class="muted">While an admin is away, Claude's proposals do not count them as an admin who can confirm, so the warnings say who can really confirm. They can still sign in and do everything. It ends by itself after the day you choose (at most ${AWAY_MAX_DAYS} days ahead).</p>
      <label for="aw-e">Admin</label><select id="aw-e">${rows.filter((a) => a.role === 'full').map((a) => `<option value="${esc(a.email)}">${esc(a.name)}</option>`).join('')}</select>
      <label for="aw-d">Away until (the last day away)</label><input id="aw-d" type="date" min="${esc(saToday())}" max="${esc(awayLast())}">
      <button class="btn" type="button" id="aw-go">Mark away</button></details>` : ''}
    ${canBe.length ? `<details class="card fold" id="dp-fold"><summary><h2>Make a deputy</h2></summary><p>A deputy is a full admin who is a super admin too, so the work goes on when you are not there. A deputy may:</p>
      <ul><li>confirm payments, also while only super admins confirm them</li><li>confirm alone, while "Super admin confirms alone" is on and their own BP number is filled in (or they said they are not a member)</li><li>change the society settings and use the super admin tools</li></ul>
      <p>A deputy is not an owner. They cannot add, change or remove an admin, or choose who approves payouts. A family is still paid only after two approvals.</p>
      <p class="muted">It takes effect after 48 hours. Every full admin sees it at the top of To do and can stop it before then. You can stop a deputy here at any time, at once.</p>
      <label for="dp-e">Admin</label><select id="dp-e">${canBe.map((a) => `<option value="${esc(a.email)}">${esc(a.name)}</option>`).join('')}</select>
      <button class="btn" type="button" id="dp-go">Make deputy</button></details>` : ''}
    ${S.me.owner ? `<h2 class="sec">Who approves payouts</h2><div class="card"><p class="muted">Tick 2 to 5 full admins. Any 2 of the people ticked must approve a payout to a family before the money is sent (both, when 2 are ticked). A change to this list waits 48 hours, unless a second owner confirms it.</p>
      ${rows.filter((a) => a.role === 'full').map((a) => `<label class="check"><input type="checkbox" data-appr="${esc(a.email)}" ${approvers().some((x) => x.email === a.email) ? 'checked' : ''}><span>${esc(a.name)}</span></label>`).join('')}
      <button class="btn" type="button" id="ap-go">Save</button></div>` : ''}
    ${S.me.owner ? `<h2 class="sec">Death certificates</h2><div class="card"><p class="muted">How long to keep a death certificate after the family is paid or the request is not accepted. After that it is deleted at night and cannot be brought back (the request and its details stay). The privacy notice tells members 6 months.</p>
      <label for="cm-m">Keep for</label><select id="cm-m">${[0, 6, 12, 24, 36, 60].map((m) => `<option value="${m}" ${Number(S.soc.certMonths || 0) === m ? 'selected' : ''}>${m ? `${m} months` : 'Always (never delete)'}</option>`).join('')}</select>
      <button class="btn" type="button" id="cm-go">Save</button></div>` : ''}
    <details class="card fold"><summary><h2>Add or change an admin</h2></summary><label for="ad-n">Name</label><input id="ad-n"><label for="ad-e">Google account email</label><input id="ad-e" type="email">
    <label for="ad-r">Role</label><select id="ad-r"><option value="full">Full (money and payouts)</option><option value="limited">Limited (no money)</option></select>
    <label for="ad-bp">Their own BP number, if they are also a member</label><input id="ad-bp" inputmode="numeric" placeholder="For example BP-0012">
    <p class="muted">They then never confirm or approve anything for their own membership. Leave it empty to keep it as it is.</p>
    <button class="btn" type="button" id="ad-go">Save</button></details></section>`);
  if ($('ap-go')) $('ap-go').onclick = () => run('adminSetPayoutApprovers', { emails: [...document.querySelectorAll('[data-appr]:checked')].map((c) => c.dataset.appr) }, 'Saving…')
    .then((r) => { S.soc.payoutApprovers = r.approvers; toast(r.waiting ? waitMsg(r) : 'Saved', r.waiting ? 'sent' : 'done'); adminsView(); }, (e) => toast(e));
  $('ad-go').onclick = () => run('adminSetAdmin', { email: $('ad-e').value, name: $('ad-n').value, role: $('ad-r').value, ...($('ad-bp').value.trim() ? { bp: $('ad-bp').value.trim() } : {}) }, 'Saving…').then((r) => { toast(r && r.waiting ? waitMsg(r) : 'Saved', r && r.waiting ? 'sent' : 'done'); adminsView(); }, (e) => toast(e));
  if ($('cm-go')) $('cm-go').onclick = () => run('adminSetCertMonths', { months: Number($('cm-m').value) }, 'Saving…').then((r) => { S.soc.certMonths = r.months; toast('Saved', 'done'); }, (e) => toast(e));
  $('app').querySelectorAll('[data-pin]').forEach((b) => { b.onclick = () => twoStep(b, () => run('adminNewPin', { email: b.dataset.pin }, 'Saving…').then((r) => {
    if (r.pin) { $('pin-out').innerHTML = `<div class="card"><p class="msg ok">Your new PIN: <b>${esc(r.pin)}</b>. It is shown only now. Your old PIN no longer works, and your other phones were signed out.</p><p class="muted">Keep it to yourself. You can change it on More, Change my PIN.</p></div>`; return; }
    const url = `${location.origin}${location.pathname}?s=${encodeURIComponent(S.sid)}&pin=${encodeURIComponent(r.link)}`;
    const text = `Hello ${first(b.dataset.name)}. Your admin PIN for ${S.soc.name || 'the society'} was reset. Open this link to choose a new PIN. It works once, for ${r.hours || 48} hours. Do not share it. ${url}`;
    $('pin-out').innerHTML = linkOut({ text, link: url, note: `${b.dataset.name}'s old PIN stopped working and their phones were signed out. Send them this link to choose a new PIN. You never see it.` });
    wireCopy($('pin-out'));
  }, (e) => toast(e))); });
  $('app').querySelectorAll('[data-rmadm]').forEach((b) => { b.onclick = () => twoStep(b, () => run('adminSetAdmin', { email: b.dataset.rmadm, role: null }, 'Removing…').then(() => { toast('Removed. Their access stopped at once.', 'done'); adminsView(); }, (e) => toast(e))); });
  if ($('dp-go')) $('dp-go').onclick = () => twoStep($('dp-go'), () => run('adminSetDeputy', { email: $('dp-e').value, on: true }, 'Saving…').then((r) => { toast(waitMsg(r, true), 'sent'); adminsView(); }, (e) => toast(e)));
  $('app').querySelectorAll('[data-undeputy]').forEach((b) => { b.onclick = () => twoStep(b, () => run('adminSetDeputy', { email: b.dataset.undeputy, on: false }, 'Saving…').then(() => { toast('Done. They are an ordinary full admin again.', 'done'); adminsView(); }, (e) => toast(e))); });
  // 2.88.9: a super admin marks a full admin away until a day, or back now (the server checks the day and logs it).
  if ($('aw-go')) $('aw-go').onclick = () => {
    const until = $('aw-d').value;
    if (!until) return toast('Choose the last day they are away.', 'hint');
    twoStep($('aw-go'), () => run('adminSetAway', { email: $('aw-e').value, until }, 'Saving…').then(() => { toast('Marked away. They can still sign in and act.', 'done'); adminsView(); }, (e) => toast(e)));
  };
  $('app').querySelectorAll('[data-awayback]').forEach((b) => { b.onclick = () => twoStep(b, () => run('adminSetAway', { email: b.dataset.awayback, until: null }, 'Saving…').then(() => { toast('Marked back.', 'done'); adminsView(); }, (e) => toast(e))); });
}

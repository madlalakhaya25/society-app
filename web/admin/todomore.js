// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.26.0 (the owner's list of 19 Dec 2026): the four new To do lists and the member page's new parts. Full admins only.
//   Remind today            members who still owe on day 3 or 4 of a contribution (the way back, 24 Dec 2026: also the last day before a
//                           hold, and days 1 and 3 of a new hold; at most three for each contribution): each Remind opens WhatsApp with the message
//                           (shell.js callRemindMsg) and ticks it (adminMarkReminded); "Remind all" goes through them one by one
//   Extra days              extra days on one contribution (2.34.0: given at once by one full admin on the member's page; an ask
//                           from before 2.34.0 any full admin gives or refuses, the one who asked included)
//   Who pays for whom       Claude's suggestions for the payer register; one full admin confirms (one tap) or rejects each
//                           (2.36.0: one card per payer, only a payer of two or more BP numbers or a name that is not the
//                           member's; the rest are linked or closed with one tap, "Link and close them")
//   Warnings from Claude    linked accounts, paid late twice (60 days), a death soon after a hold
// 2.34.0 (the owner's trim of 19 Dec 2026): extra days and who pays for whom are parts of To do > Confirm with one tap (todo.js).
// Claude's warnings are no longer in To do: the member's page shows them, read only.
// Claude only suggests; everything here is a person's decision, and the server checks each one again.
// 2.84.2: flagsInto, Claude's flags (claudeflags.js draws them) on To do, the member page and Fix the money, with Dismiss (full admins).
import { esc, R, fmtWhen, wa } from './format.js';
import { S, $, full, sp } from './state.js';
import { run, toast, loadExtras, callRemindMsg, empty, twoStep, pageCheck } from './shell.js';
import { remindQueue } from './members.js';
import { askText } from './todoitems.js';
import { reasonHtml } from './reasons.js';
import { renderTodo } from './todo.js';
import { noteDone } from './apdone.js'; // Approvals > Done
import { payerItemCard, tidyCard, remindLine, extraCard, flagLine, flagSaidRead } from './flags.js';
import { db, collection, query, where, getDocs } from './backend.js';
import { flagsFor, flagsHtml } from './claudeflags.js';

const more = () => (S.extra && S.extra.more) || { remind: [], extra: [], payerLinks: [], payerTidy: {} };
/** The member as callRemindMsg wants them: { n, bp, hold } (on hold: the message says when support is back). */
const who = (r) => ({ n: r.n, bp: r.bp, hold: !!r.hold, link: S.payLinks[r.bp] }); // link (2.81.0): their own pay link, when made
/** "12 reminded, 7 paid" over the last 7 days (week.js remindScore), or '' before anyone was reminded. */
export const scoreLine = (s) => (s && s.reminded ? `${s.reminded} reminded, ${s.paid} paid (last 7 days)` : '');
const msgFor = (r) => callRemindMsg(r.call, who(r), r.owesCalls);
/** Reload the extra lists and draw the list again. */
async function again() { try { await loadExtras(true); } catch (e) { toast(e); } renderTodo(); }

/** The list for one of the parts (remind, extra, payerlinks), or null for another. */
export function moreHtml(tab) {
  const m = more();
  if (tab === 'remind') {
    const score = scoreLine(m.remindScore);
    if (!m.remind.length) return (score ? `<p><b>${esc(score)}</b></p>` : '') + empty('Nobody to remind today.');
    const left = m.remind.filter((r) => !r.reminded);
    return `${score ? `<p><b>${esc(score)}</b></p>` : ''}<p class="muted">Members who still owe a contribution: on day 3, on the last day before their family's support goes on hold, and on days 1 and 3 of a new hold (after that they are in On hold). At most three reminders for each contribution; a member drops off once they pay or a payment waits for a check. Each Remind opens WhatsApp with the message written for you; the app cannot send WhatsApp on its own.</p>
      ${left.length ? `<div class="row tools"><button class="btn" type="button" id="rt-all">Remind all ${left.length} on WhatsApp</button></div>` : ''}<div class="card">${m.remind.map((r) => remindLine(r, wa(r.c, msgFor(r)), !!S.payLinks[r.bp], full())).join('')}</div>`;
  }
  if (tab === 'extra') return (m.extra || []).length ? m.extra.map((a, i) => extraCard(a, i)).join('') : empty();
  if (tab === 'payerlinks') {
    const items = m.payerLinks || [], tidy = tidyCard(m.payerTidy);
    if (!items.length && !tidy) return empty();
    return `<p class="muted">Only the payers to check: one person who paid for two or more BP numbers (most first), or a name that is not the member's. A payer who pays only for their own BP number is linked when their payment is confirmed. Learned only from confirmed payments, never from the BP number in the reference.</p>${tidy}${items.map(payerItemCard).join('')}`;
  }
  return null;
}

/** Wire the buttons of the lists. */
export function moreWire(box, tab) {
  const m = more();
  if (tab === 'remind' && $('rt-all')) $('rt-all').onclick = () => remindQueue(m.remind.filter((r) => !r.reminded && wa(r.c, '')).map((r) => ({ ...who(r), s: r.s, c: r.c, r })), (e) => msgFor(e.r),
    (e) => run('adminMarkReminded', { callId: e.r.callId, bp: e.r.bp }, false).then(() => { e.r.reminded = true; }, () => {}));
  // 2.81.0: "+ Pay link": their own pay link (a new one stops the one before); the row's Remind then carries it.
  box.querySelectorAll('[data-rpl]').forEach((b) => { b.onclick = () => run('adminPayLink', { op: 'make', bp: b.dataset.rpl }, 'Making a link…')
    .then((l) => { S.payLinks[b.dataset.rpl] = l; renderTodo(); }, (e) => toast(e)); });
  box.querySelectorAll('[data-xtra]').forEach((b) => { b.onclick = async () => {
    const a = m.extra[Number(b.dataset.xtra)]; if (!a) return;
    const give = b.dataset.d === 'give';
    // 2.34.0: one tap to give it (any full admin); refusing asks why, as before.
    const note = give ? '' : await askText(`Refuse extra time for ${a.bp}?`, { label: 'Why? (kept in the activity log)', reasons: 'notExtra', ok: 'Refuse', required: false });
    if (note === null) return;
    run('adminExtraTime', { op: give ? 'give' : 'refuse', id: a.id, note }, 'Saving…').then(() => { toast(give ? `Extra time given: no hold for ${a.callId} until ${fmtWhen(a.until)}.` : 'Saved.', 'done'); noteDone({ key: `extra:${a.id}`, title: 'Extra days to pay', who: a.bp, code: a.callId, how: give ? 'Given' : 'Refused' }); again(); }, (e) => toast(e));
  }; });
  // 2.36.0: one payer at a time. Yes: every BP number waiting goes into one payer (one tap). Not this one: that BP number, asks why.
  const item = (i) => (m.payerLinks || [])[Number(i)];
  box.querySelectorAll('[data-pyes]').forEach((b) => { b.onclick = () => {
    const it = item(b.dataset.pyes); if (!it) return;
    const keys = (it.bps || []).flatMap((r) => r.keys || []);
    run('adminPayerDecide', { keys, decision: 'confirm' }, 'Saving…').then((r) => { toast(`Saved: ${r.id} pays for ${(it.bps || []).map((x) => x.bp).join(', ')}.`, 'done'); noteDone({ key: `payer:${r.id}`, title: 'Who pays for whom', who: (it.bps || []).map((x) => x.bp).join(', '), code: r.id, how: 'Confirmed' }); again(); }, (e) => toast(e));
  }; });
  box.querySelectorAll('[data-pnot]').forEach((b) => { b.onclick = async () => {
    const [i, j] = b.dataset.pnot.split(':'), it = item(i), r = it && (it.bps || [])[Number(j)];
    if (!r || !(r.keys || []).length) return;
    const note = await askText(`${it.label} does not pay for ${r.bp}?`, { label: 'Why? (optional)', reasons: 'notPayer', ok: 'Not this member', required: false });
    if (note === null) return;
    run('adminPayerDecide', { keys: r.keys, decision: 'reject', note }, 'Saving…').then(() => { toast('Saved: it will not be suggested again.', 'done'); noteDone({ key: `payer:${r.bp}`, title: 'Who pays for whom', who: r.bp, code: '', how: 'Not this member' }); again(); }, (e) => toast(e));
  }; });
  const tidy = box.querySelector('#py-tidy');
  if (tidy) tidy.onclick = () => twoStep(tidy, () => run('adminPayerTidy', {}, 'Saving…').then((r) => {
    toast(`Linked ${r.linked}, closed ${r.closed}.${r.left ? ` ${r.left} left: tap again.` : ''}`, 'done'); again();
  }, (e) => toast(e)));
}

/* ---------- 2.84.2: Claude's flags on the cards they are about (claudeflags.js draws them) ---------- */

/** The open flags, kept for a minute (a dismiss asks again). */
const KEEP_MS = 60e3;
export async function loadFlags(force = false, dismissed = false) {
  const k = dismissed ? 'cflagsAll' : 'cflags';
  if (!force && S[k] && Date.now() - S[k].at < KEEP_MS) return S[k].list;
  const r = await run('adminClaudeFlags', dismissed ? { dismissed: true } : {}, false);
  S[k] = { at: Date.now(), list: (r && r.flags) || [] };
  return S[k].list;
}

/**
 * Show the flags for a place in el (added at its end; never replaces what is there), with their Dismiss buttons. Full admins only;
 * a list that could not be read shows nothing (flags are warnings, never in the way of the work). after: called when one was dismissed.
 */
export async function flagsInto(el, { place = '', bp = '', title, dismissed = false, after = () => {} } = {}) {
  if (!el || !full()) return;
  let list;
  try { list = await loadFlags(false, dismissed); } catch (e) { return; }
  const shown = dismissed ? list.filter((f) => (!bp || f.bp === bp)) : flagsFor(list, { place, bp });
  const html = flagsHtml(shown, title);
  if (!html || !el.isConnected) return;
  // Painted again (To do redraws its lists): the section from before goes first, so it is never shown twice.
  el.querySelectorAll(':scope > .cfbox').forEach((x) => x.remove());
  const box = document.createElement('div');
  box.className = 'cfbox';
  box.innerHTML = html;
  el.appendChild(box);
  box.querySelectorAll('[data-cfdismiss]').forEach((b) => { b.onclick = () => dismiss(b.dataset.cfdismiss, box, after); });
}
async function dismiss(id, box, after) {
  const why = await askText(`Dismiss ${id}?`, { label: 'Why? (kept in the activity log)', ok: 'Dismiss', required: true });
  if (why === null) return;
  try {
    await run('adminFlagDismiss', { id, why }, 'Saving…');
    S.cflags = null; S.cflagsAll = null;
    const card = box.querySelector(`[data-flag="${id}"]`);
    if (card) card.outerHTML = `<p class="msg ok">${esc(id)} dismissed. It is kept in the activity log.</p>`;
    toast(`${id} dismissed.`, 'done'); after();
  } catch (e) { toast(e); }
}

/* ---------- the member page (full admins): Paid by, Claude's warnings, extra time ---------- */

/**
 * The member page's new parts: "Paid by" (the payer register), Claude's warnings about the member and extra time on an open contribution.
 * 2.124.0: the warnings are at the top of More (#m-warn). warned(n): how many are open now, so the tab can be marked; also after a dismiss.
 * On a laptop another member can be opened beside the list before the answers are here: then nothing is drawn, and every place is looked up in
 * this member's own page (box's section), never on the whole page, where the same names are the other member's.
 */
export async function memberMore(bp, m, box, warned = () => {}) {
  if (!full() || !box) return;
  const [payers, flags, asks, calls] = await Promise.all([
    run('adminPayers', { bp }, false).catch(() => null), run('adminFlags', { bp }, false).catch(() => null), run('adminExtraTime', { op: 'list', bp }, false).catch(() => null),
    getDocs(query(collection(db, sp() + '/calls'), where('open', '==', true))).then((r) => r.docs.map((d) => ({ id: d.id, ...d.data() })), () => []),
  ]);
  if (!box.isConnected) return; // another member, or another page, meanwhile
  const page = box.closest('[data-mbp]'), at = (id) => page.querySelector('#' + id);
  const paidBy = payers ? payers.payers : [], waitingLinks = payers ? payers.items || payers.suggestions : []; // 2.36.0: payers to check
  const fl = flags ? flags.flags : [];
  const owe = calls.filter((c) => m.status === 'active' && !(m.calls || {})[c.id]).sort((a, b) => (a.id < b.id ? -1 : 1));
  const set = (asks && asks.settings) || { on: true, maxDays: 3 }, mine = (asks && asks.asks) || [];
  const given = Object.entries(m.extra || {});
  box.innerHTML = `<h2 class="fsec">Paid By</h2><div class="card">${paidBy.length ? paidBy.map((p) => `<div class="urow"><span><b>${esc(p.label)}</b> (${esc(p.id)})<br><span class="muted">Pays for ${esc(p.pays.join(', '))}${p.recent.length ? `. Last: ${esc(p.recent.map((x) => `${x.no} ${R(x.amount)}`).join(', '))}` : ''}</span></span></div>`).join('') : '<p class="muted">No payer in the register yet.</p>'}
      ${waitingLinks.length ? `<p class="muted">${waitingLinks.length} ${waitingLinks.length === 1 ? 'payer waits' : 'payers wait'} to be checked in Approvals, Confirm with one tap (Who pays for whom).</p>` : ''}<button class="btn alt" type="button" data-go="payers">Payers</button></div>`;
  const wb = at('m-warn') || box, warns = `${fl.length ? `<h2 class="fsec">Warnings from Claude (${fl.length})</h2><div class="card">${fl.map((f) => `<p>${esc(flagLine(f, bp))}${flagSaidRead(f) ? `<br><span class="muted">${esc(flagSaidRead(f))}</span>` : ''}</p>`).join('')}<p class="muted">For admins only, to read. A warning stops nothing and decides nothing.</p></div>` : ''}`;
  if (wb === box) wb.insertAdjacentHTML('beforeend', warns); else wb.innerHTML = warns;
  const extra = `<details class="card fold"><summary><h2>Extra Time${given.length ? ` <span class="muted">(${given.length})</span>` : ''}</h2></summary>
      ${given.map(([id, x]) => `<p class="msg ok">${esc(id)}: no hold until ${esc(fmtWhen(x.until))} (${x.days} ${x.days === 1 ? 'day' : 'days'}, ${esc(x.reason || '')}; asked by ${esc(x.askedBy || '')}, given by ${esc(x.givenBy || '')}).</p>`).join('')}
      ${mine.filter((a) => a.status === 'asked').map((a) => `<p class="msg warn">${esc(a.callId)}: ${a.days} extra ${a.days === 1 ? 'day' : 'days'} asked by ${esc(a.askedBy)} before this update, waiting in Approvals, Confirm with one tap.</p>`).join('')}
      ${!set.on ? '<p class="muted">Extra time is switched off (a super admin can switch it on in More, Society settings).</p>'
        : owe.length && !m.onHold ? `<p class="muted">Give extra days to pay one open contribution, before its due time, once per contribution. At most ${set.maxDays} ${set.maxDays === 1 ? 'day' : 'days'}. It is given at once and kept in the activity log with your reason. No hold for it until the new time; after that the normal hold applies.</p>
          <label for="xt-c">Contribution</label><select id="xt-c">${owe.map((c) => `<option value="${esc(c.id)}">${esc(c.id)} · due ${esc(fmtWhen(c.due))}</option>`).join('')}</select>
          <label for="xt-d">Extra days</label><select id="xt-d">${Array.from({ length: set.maxDays }, (_, i) => `<option value="${i + 1}">${i + 1}</option>`).join('')}</select>
          ${reasonHtml('xt-r', 'extra', { attrs: 'maxlength="160" placeholder="e.g. Paid on Friday when she gets paid"' })}<button class="btn" type="button" id="xt-go">Give Extra Time</button>`
          : `<p class="muted">${m.onHold ? 'On hold: extra time is only before the due time.' : 'Nothing open to pay.'}</p>`}
    </details>`;
  // 2.91.2: extra time is in the More tab (members.js #m-extra); without that box it stays here, as before.
  const xb = at('m-extra');
  if (xb) xb.innerHTML = extra; else box.insertAdjacentHTML('beforeend', extra);
  const count = () => { if (box.isConnected) warned(fl.length + wb.querySelectorAll('[data-flag]').length); }; // a dismissed one is a line without data-flag
  flagsInto(wb, { bp, after: count }).then(count, count); // 2.84.2: every open flag Claude left about this member, with Dismiss
  const go = at('xt-go');
  // 2.56.1: the reason is checked here first (the server asks for a few words), with the words under the box.
  if (go) go.onclick = () => pageCheck([['xt-r', 'letters:5', 'Choose why, or type it in a few words.']]) && run('adminExtraTime', { op: 'ask', bp, callId: at('xt-c').value, days: Number(at('xt-d').value), reason: at('xt-r').value }, 'Saving…')
    .then((r) => { toast(`Extra time given: no hold for it until ${fmtWhen(r.until)}.`, 'done'); if (box.isConnected) memberMore(bp, m, box, warned); }, (e) => toast(e));
}


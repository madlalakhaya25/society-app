// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.72.0, auto-linking (option 1) on the admin site, in its own module so Bank vs app's layout can change around it:
//   - "N tied by the app" under the Bank vs app headline, with See them: each line the app tied, its rule, and Put back.
//   - "Ties to look at" (super admins, read only): old one-tap ties from the money check where a line of the same day names the member's
//     own BP number and is free or tied elsewhere (lib/tielook.js). The usual Put back and Move, with the same approvals as always.
//   - The switch "Tie certain lines automatically" for More > Society settings (super admins; on unless switched off).
//   - 2.100.0: the switch "Add cash deposit fees to the ledger" there too (super admins; off unless switched on), with what it would add.
// The HTML builders are pure (the unit tests read them); wire* functions talk to the server.
import { esc, R } from './format.js';
import { $, S, superAdmin } from './state.js';
import { run, toast, sentToSecond, readFailed } from './shell.js';
import { askSure, askText } from './todoitems.js';

// The switch is on Society settings, which loads at start: so the Bank vs app helpers (bankfix.js, loaded when Bank and fixes is first
// opened) are not imported here; these two are the same as bankfix.js rr and day.
const rr = (c) => { const n = Math.round(Number(c) || 0), r = R(Math.abs(n) / 100).replace(/^−/, ''); return (n < 0 ? '−' : '') + (/\.\d\d$/.test(r) ? r : `${r}.00`); };
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const day = (d) => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(String(d || '')); return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}` : String(d || ''); };

/** A number or code that must not break over two lines (as bankgap.js nw). */
const nw = (t) => `<span class="nw">${esc(t)}</span>`;

/** The rule of a tie the app made, in plain words (2.75.0: cd-ref, a cash deposit by its BP number or the reference typed on its slip). */
export const ruleWords = (r) => (r === 't1' ? 'same member, same amount, in date order' : r === 't0' ? 'BP number, the only pair' : r === 'cd-ref' ? 'cash deposit: BP number or the slip reference, the only pair'
  : /^cash batch /.test(String(r || '')) ? String(r) : 'the app\'s certain rule');

/** "12 tied by the app (R900.00) · See them", or '' when the app tied none of this statement's lines. */
export function byAppHtml(g) {
  const b = g && g.byApp;
  if (!b || !b.lines) return g && g.auto === false ? '<p class="muted">Tying certain lines automatically is switched off: two admins tie every line.</p>' : '';
  return `<p class="bgapp"><b>${b.lines} tied by the app</b> (${rr(b.amount)}) <button class="link inl" type="button" id="bg-appsee" aria-expanded="false">See them</button></p><div id="bg-applist" hidden></div>`;
}
/** The lines the app tied: payment, member, amount, date, the rule; Put back on each. */
export function byAppList(g) {
  const rows = (g.byApp && g.byApp.rows) || [];
  return `<div class="bgapplist">${rows.map((x) => `<div class="bgrow mrow nt"><div class="mbody"><p class="mhead"><span>${nw(day(x.d))} · ${[x.bp, ...(x.refs || [])].filter(Boolean).map(nw).join(' · ')}</span><b class="amt">${rr(x.amount)}</b></p>
    <p class="mwhy">Rule: ${esc(ruleWords(x.rule))}</p>${x.shut ? `<p class="mwhy">No Put back: ${esc(x.shut)} is closed.</p>` : x.keys.length === 1 ? `<div class="mcact mlinks"><button class="link inl" type="button" data-appback="${esc(x.keys[0])}">Put back</button></div>` : ''}</div></div>`).join('')}
    <p class="muted">A tie is a note: no money moved. Put back takes the tie off, and the app will never tie that line by itself again.</p></div>`;
}
export function wireByApp(again, g) {
  const see = $('bg-appsee'), list = $('bg-applist');
  if (!see || !list) return;
  see.onclick = () => { const open = list.hidden; if (open && !list.innerHTML) { list.innerHTML = byAppList(g); wireBack(); } list.hidden = !open; see.setAttribute('aria-expanded', String(open)); see.textContent = open ? 'Hide them' : 'See them'; };
  const wireBack = () => list.querySelectorAll('[data-appback]').forEach((b) => { b.onclick = async () => {
    if (!(await askSure('Put this bank line back? Its tie is taken off, and the app will not tie it by itself again. No money moves.', 'Put back'))) return;
    run('adminTiePutBack', { key: b.dataset.appback }, 'Saving…').then(() => { toast('Put back.', 'done'); again(); }, (e) => toast(e));
  }; });
}

/** One row of "Ties to look at" (numbers only). */
export function lookRow(x, i) {
  const old = `${day(x.tied.d)} (${x.tied.days === 0 ? 'the same day' : `${Math.abs(x.tied.days)} ${Math.abs(x.tied.days) === 1 ? 'day' : 'days'} ${x.tied.days < 0 ? 'before' : 'after'}`}, ${x.tied.names ? `names ${esc(x.bp)}` : `does not name ${esc(x.bp)}`})`;
  const better = x.better.tiedTo ? `tied to ${nw(x.better.tiedTo)}` : 'not tied';
  const move = x.better.tiedTo && /^P-\d+$/.test(x.better.tiedTo);
  return `<div class="bgrow mrow nt"><div class="mbody"><p class="mhead"><span><b>${nw(x.no)}</b> · ${nw(x.bp)} · paid ${nw(day(x.paidOn))}</span><b class="amt">${rr(x.amount)}</b></p>
    <p class="mwhy">Tied to a line of ${old}. A line of ${esc(day(x.better.d))} names ${esc(x.bp)} for ${rr(x.better.amount)}: ${better}.</p>
    <div class="mcact mlinks"><button class="link inl" type="button" data-lookback="${i}">Put back the old tie</button>${move ? `<button class="link inl" type="button" data-lookmove="${i}">Move it from ${esc(x.better.tiedTo)}</button>` : ''}</div></div></div>`;
}
/** The card: closed until opened, so a slow phone loads it only when wanted. */
export const lookHtml = () => (superAdmin() ? `<details class="card fold" id="bg-look"><summary><span class="fold-t"><h2>Ties to look at</h2><small class="muted">Old one-tap ties</small></span></summary><div id="bg-lookbox"><p class="muted">Opening…</p></div></details>` : '');
export function wireLook(again) {
  const box = $('bg-look');
  if (!box) return;
  const read = async () => {
    if (!box.open || box.dataset.done) return;
    box.dataset.done = '1';
    let r;
    try { r = await run('adminTiesToLook', {}, false); } catch (e) { box.dataset.done = ''; readFailed($('bg-lookbox'), e, read); return; }
    const rows = r.rows || [];
    box.querySelector('summary small').textContent = `${rows.length} to look at`;
    $('bg-lookbox').innerHTML = `<p class="muted">The money check used to tie lines with one tap (a BP number or a name, within R5 and 10 days, the closest first). These look wrong: another line of the paid date names the member's own BP number. The app does not change them. Look at each one: Put back the old tie (any full admin), then the app ties the right line by itself, or Move the line (a super admin asks, a different full admin approves). No money moves.</p>
      ${rows.length ? rows.map(lookRow).join('') : '<p class="msg ok">Nothing to look at.</p>'}`;
    $('bg-lookbox').querySelectorAll('[data-lookback]').forEach((b) => { b.onclick = async () => {
      const x = rows[Number(b.dataset.lookback)]; if (!x) return;
      if (!(await askSure(`Put back the tie of ${x.no} to the line of ${day(x.tied.d)}? ${x.no} is then free for the line of ${day(x.better.d)}. No money moves.`, 'Put back'))) return;
      run('adminTiePutBack', { key: x.tied.key }, 'Saving…').then(() => { toast('Put back. Tap Tie now in Bank and app, or the app ties it tonight.', 'done'); again(); }, (e) => toast(e));
    }; });
    $('bg-lookbox').querySelectorAll('[data-lookmove]').forEach((b) => { b.onclick = async () => {
      const x = rows[Number(b.dataset.lookmove)]; if (!x) return;
      const reason = await askText(`Move the line of ${day(x.better.d)} from ${x.better.tiedTo} to ${x.no}?`, { label: `Every bank line of ${x.better.tiedTo} moves to ${x.no}. Put back the old tie of ${x.no} first. A different full admin approves. Why?`, reasons: 'bankLines', ok: 'Ask to move' });
      if (!reason) return;
      run('adminMoveBankLine', { from: x.better.tiedTo, to: x.no, reason }, 'Sending…').then((m) => { if (!sentToSecond(m)) toast('Moved.', 'done'); }, (e) => toast(e));
    }; });
  };
  box.addEventListener('toggle', read);
}

/* ---------- More > Society settings: the switch ---------- */
const autoState = (on) => (on ? 'On: the app ties certain lines' : 'Off: two admins tie every line');
export function autoTieHtml() {
  if (!superAdmin()) return '';
  const on = !(S.soc && S.soc.autoTie && S.soc.autoTie.on === false);
  return `<details class="card fold" id="ss-autotie"><summary><span class="fold-t"><h2>Tie certain lines automatically</h2><small class="muted">${autoState(on)}</small></span></summary>
    <label for="at-on">Tie certain lines automatically</label><select id="at-on"><option value="1"${on ? ' selected' : ''}>On</option><option value="0"${on ? '' : ' selected'}>Off</option></select>
    <label for="at-w">Why (kept in the log)</label><input id="at-w" maxlength="160" autocomplete="off" placeholder="e.g. A wrong tie was found">
    <p class="msg err" id="at-e" role="alert"></p><button class="btn alt" type="button" id="at-go">Save</button>
    <details><summary>How this works</summary><p>When it is on, the app ties a bank line to a payment by itself, when a statement is saved and every night, only when it is certain: the same amount, the member's BP number and dates at most 3 days apart, and nothing else fits. Or the same member and amount, paired in date order. Or a cash batch's code and its exact total.</p>
    <p>A tie is a note: it never confirms a payment and never moves money. Put back undoes one. When it is off, two admins tie every line.</p></details></details>`;
}
export function autoTieWire() {
  if (!$('at-go')) return;
  $('at-go').onclick = () => {
    const on = $('at-on').value === '1', reason = $('at-w').value.trim();
    if (!on && reason.length < 3) { $('at-e').textContent = 'Say why (it is kept in the log).'; $('at-w').focus(); return; }
    run('adminSetAutoTie', { on, reason }, 'Saving…').then(() => {
      S.soc.autoTie = { on }; $('at-e').textContent = ''; toast('Saved', 'done');
      $('ss-autotie').querySelector('summary small').textContent = autoState(on);
    }, (e) => { $('at-e').textContent = e.message; });
  };
}

/* ---------- 2.100.0, More > Society settings: the cash deposit fees in the ledger (the server: admincashfee.js) ---------- */
const feeState = (on) => (on ? 'On: the app adds them' : 'Off: not in the ledger');
const feeN = (n) => `${n} cash ${n === 1 ? 'deposit' : 'deposits'}`;
/** The preview in words (pure). x: adminCashFees's answer, amounts in rand. */
export function cashFeeWords(x) {
  const { added = 0, addedR = 0, back = 0, backR = 0 } = (x && x.add) || {}, b = (x && x.booked) || { count: 0, amount: 0 };
  const more = [added ? `${feeN(added)}, ${R(addedR)} would be added` : '', back ? `${feeN(back)}, ${R(backR)} would be taken back` : ''].filter(Boolean).join('. ');
  return [b.count ? `In the ledger now: ${feeN(b.count)}, ${R(b.amount)}.` : '', more ? `${more}${x.on ? ' tonight' : ''}.` : b.count ? 'Nothing to add.' : 'No cash deposit fee to add.'].filter(Boolean).join(' ');
}
export function cashFeeHtml() {
  if (!superAdmin()) return '';
  const on = !!(S.soc && S.soc.cashFees && S.soc.cashFees.on === true);
  return `<details class="card fold" id="ss-cashfee"><summary><span class="fold-t"><h2>Add cash deposit fees to the ledger</h2><small class="muted">${feeState(on)}</small></span></summary>
    <p class="msg info">Turn it on only after the deposits with no owner and the payments not in the bank are sorted out, or the bank check could pass while money is still not explained.</p>
    <div id="cf-p" role="status"><p>Counting…</p></div>
    <label for="cf-on">Add cash deposit fees to the ledger</label><select id="cf-on"><option value="1"${on ? ' selected' : ''}>On</option><option value="0"${on ? '' : ' selected'}>Off</option></select>
    <label for="cf-w">Why (kept in the log)</label><input id="cf-w" maxlength="160" autocomplete="off" placeholder="e.g. The deposits are sorted out">
    <p class="msg err" id="cf-e" role="alert"></p><button class="btn alt" type="button" id="cf-go">Save</button>
    <details><summary>How this works</summary><p>A member adds R5 on a cash or ATM deposit (R80 for R75). It is the cash deposit fee (R5, kept by the society). When this is on, the app adds each one to the ledger as money in, on the day of its bank line. No second admin is needed for each R5.</p>
    <p>It is only for a cash deposit tied to a confirmed payment, one fee for each deposit. An EFT never has one. If a tie or a payment changes, the app adds a new entry that puts the fee right. Members never see it.</p>
    <p>If you turn it off, the fees already added stay and no new ones are added.</p></details></details>`;
}
export function cashFeeWire() {
  const box = $('ss-cashfee');
  if (!box) return;
  const read = async () => {
    if (!box.open || box.dataset.done) return;
    box.dataset.done = '1';
    try { $('cf-p').innerHTML = `<p>${esc(cashFeeWords(await run('adminCashFees', {}, false)))}</p>`; } catch (e) { box.dataset.done = ''; readFailed($('cf-p'), e, read); }
  };
  box.addEventListener('toggle', read);
  $('cf-go').onclick = () => {
    const on = $('cf-on').value === '1', reason = $('cf-w').value.trim();
    if (on && reason.length < 3) { $('cf-e').textContent = 'Say why (it is kept in the log).'; $('cf-w').focus(); return; }
    run('adminSetCashFees', { on, reason }, 'Saving…').then((r) => {
      S.soc.cashFees = { on }; $('cf-e').textContent = '';
      toast(!on ? 'Saved' : r.done ? `Saved. ${feeN(r.done.added)}, ${R(r.done.addedR)} added.` : 'Saved. The app adds them tonight.', 'done');
      box.querySelector('summary small').textContent = feeState(on); box.dataset.done = ''; read();
    }, (e) => { $('cf-e').textContent = e.message; });
  };
}

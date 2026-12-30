// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// The money ledger (in Money, with the monthly report inside since 2.10.0), and the More screens: PIN, POPIA, notices and how-to
// videos; and More numbers, the owner's fold on This week (2.32.0: was Insights, with the problems list). (Listed twice moved to To do and Bank deposits to the
// bank statement check in 2.10.0.)
import { admin, db, collection, query, orderBy, limit, getDocs } from './backend.js';
import { esc, fmtDate, fmtWhen, fmtMonth, R, wa, first } from './format.js';
import { $, S, sp, superAdmin, full, aloneNow } from './state.js';
import { view, backMore, backMoney, run, toast, empty, busy, kv, twoStep, stillHere, readFailed } from './shell.js';
import { ring, barsSvg } from './todo.js';
import { doneTo } from './app.js';
import { askText } from './todoitems.js';
import { downloadCsv } from './members.js';
import { byMonth, otherMoney, cashFeesIn, pairedEntries } from './adminnav.js';
import { moneyRow } from './aprows.js';
import { undoBtn, wireOtherUndo } from './otherundo.js'; // 2.91.1: Undo M-… on a confirmed other money row

/**
 * The money ledger (full admins): every rand in and out of the fund, the balance, and other money waiting for a second admin.
 * Two views: Entries, and By month (2.10.0: the Monthly report, worked out from the same entries, so there is one set of totals).
 */
const LEDGER_PAGE = 60;
const monthName = (k) => (k === 'unknown' ? 'No date' : fmtMonth(k + '-01'));
const kR = (v) => 'R' + (v >= 1000 ? Math.round(v / 100) / 10 + 'k' : v);
/** By month: money in per month (chart), and a table of money in, members' payments and money out. */
function monthHtml(entries) {
  const rows = byMonth(entries);
  if (!rows.length) return empty('Nothing in the ledger yet.');
  const chart = rows.filter((x) => x.month !== 'unknown').slice(0, 8).reverse().map((x) => ({ l: new Date(x.month + '-01T00:00:00').toLocaleDateString('en-ZA', { month: 'short' }), v: x.in }));
  return `<div class="card"><h3 class="ch" style="margin-top:0">Money in per month</h3>${barsSvg(chart, kR)}</div>
    <div class="card tbl"><table class="t tight"><thead><tr><th align="left">Month</th><th align="right">In</th><th align="right">Payments</th><th align="right">Out</th></tr></thead><tbody>
    ${rows.map((x) => `<tr><td>${esc(monthName(x.month))}</td><td align="right">${R(x.in)}</td><td align="right">${x.n}</td><td align="right">${R(x.out)}</td></tr>`).join('')}</tbody></table></div>
    <p class="muted">From the ledger entries, by the day on each entry. Payments counts members' payments. Out is every rand that went out: families, costs and corrections.</p>`;
}
/** 2.54.0: the boost pot: part of the balance, set aside for families (pot.js). */
function potCard(p) {
  const line = (l) => `<div class="urow"><span><b>${esc(l.id)}</b>${l.no ? ` · ${esc(l.no)}` : ''}</span><span>${l.in > 0 ? `<b class="amt ok">+${R(l.in)}</b> ` : ''}${l.out > 0 ? `<b class="amt">−${R(l.out)}</b>` : ''}</span></div>`;
  return `<details class="card fold" id="lg-pot"><summary><span class="fold-t"><h2>Boost pot ${esc(R(p.balance))}</h2><small class="muted">${p.on ? 'Part of the balance, set aside for families' : 'Off'}</small></span></summary>
    ${kv([['Above what families receive', R(p.into)], [`R5 added by choice (${p.gifts})`, R(p.gave)], ['Given to families', R(p.out)]])}
    ${p.lines.map(line).join('')}<p class="muted">Members voted: ${esc(p.vote)} (${esc(p.by)}, ${esc(fmtDate(p.at))}). Members never see these amounts.</p></details>`;
}
/**
 * 2.55.0: help to finish (boost.js): what members gave families, given back and written off. It is not in the ledger: it moves money
 * members paid ahead (credit) to a family, and the family's payment is in the ledger as usual.
 */
function boostCard(b) {
  const sum = (k) => b.list.reduce((t, x) => t + Number(x[k] || 0), 0);
  const line = (x) => `<div class="urow"><span><b>${esc(x.no)}</b> · ${esc(x.callId)}<br><span class="muted">asked ${esc(R(x.each))} each from ${x.asked} · ${esc(x.state === 'open' ? 'open' : x.done === 'off' ? 'ended, the rest written off' : x.done === 'back' ? 'everything given back' : x.done === 'none' ? 'ended, nobody gave' : 'closed, giving back')}</span></span>
    <span>${kv([['Given', `${R(x.given)} (${x.givers})`], ['Given back', R(x.back)], ...(x.off ? [['Written off', R(x.off)]] : [])])}</span></div>`;
  return `<details class="card fold" id="lg-boost"><summary><span class="fold-t"><h2>Help to finish</h2><small class="muted">${esc(R(sum('given')))} given, ${esc(R(sum('back')))} given back</small></span></summary>
    ${kv([['Asked of members', R(b.list.reduce((t, x) => t + x.each * x.asked, 0))], ['Given to families', R(sum('given'))], ['Given back to helpers', R(sum('back'))], ['Written off', R(sum('off'))]])}
    ${b.list.map(line).join('')}<p class="muted">Not separate ledger entries: what members give comes from their payments or money paid ahead (credit), and the family's payment is in the ledger as usual.${b.vote ? ` Members voted: ${esc(b.vote)} (${esc(b.by)}, ${esc(fmtDate(b.at))}).` : ''}</p></details>`;
}
/** 2.100.0: every cash deposit fee as one folded row (they follow the ties, so there is no Undo; each one is under Entries). */
const feeFold = (f) => (!f.n ? '' : `<details class="card fold" id="lg-fees"><summary><span class="fold-t"><h2>Cash deposit fees ${esc(R(f.amount))}</h2><small class="muted">${f.n} cash ${f.n === 1 ? 'deposit' : 'deposits'}, added by the app</small></span></summary>
    ${kv(f.months.map((m) => [`${monthName(m.month)} (${m.n})`, R(m.amount)]))}<p class="muted">The cash deposit fee (R5, kept by the society). The app adds it from the bank lines, and takes it back if the line is put back. Each one is under Entries.</p></details>`);
export async function ledgerView(shown = LEDGER_PAGE, mode) {
  if (mode) S.ledgerMode = mode;
  const m = ['month', 'other'].includes(S.ledgerMode) ? S.ledgerMode : 'entries'; // 2.99.5: other, only the M- entries
  const here = stillHere();
  busy(true);
  let r, bad = null;
  // 2.54.0: the boost pot, only once it was switched on.
  const potP = S.soc.pot ? run('adminPot', { op: 'see' }, false).catch(() => null) : null;
  // 2.55.0: help to finish, once it was switched on (full admins).
  const boostP = S.soc.boost && full() ? run('adminBoost', { op: 'see' }, false).catch(() => null) : null;
  let pot = null, boost = null;
  try { r = await run('adminLedger', {}, false); pot = await potP; boost = await boostP; } catch (e) { bad = e; } finally { busy(false); }
  if (!here()) return;
  // 2.30.0: when not every entry could be read, the server says so and shows no totals (never a wrong total): say why here.
  if (!r) { view(`<section>${backMoney()}<h1>Money ledger</h1><div id="lg-fail"></div></section>`); return readFailed($('lg-fail'), bad, () => ledgerView(shown, mode)); }
  const t = r.totals, c = r.check;
  // 2.31.0: a correction entry (R0) puts a mistake right without changing the entry; the corrected entry shows the day it had before.
  // 2.58.0: a correction of money out (Bank vs app, otherFix) is money out for the difference: less went out shows as +.
  const sign = (e) => (e.kind === 'correction' ? R(0) : e.kind === 'otherFix' ? (Number(e.amount) < 0 ? '+' : '−') + R(Math.abs(Number(e.amount))) : e.undo ? (e.dir === 'in' ? '−' : '+') + R(Math.abs(Number(e.amount))) : (e.dir === 'in' ? '+' : '−') + R(e.amount)); // 2.91.1: an undo takes it back
  const what = (e) => (e.kind === 'correction' ? `Correction · ${e.ref}` : e.kind === 'otherFix' ? 'Money out corrected' : e.kind === 'payment' ? (e.undo ? 'Payment taken back' : 'Payment') : e.kind === 'credit' ? 'Added as credit' : e.kind === 'cashFee' ? `Cash deposit fee${e.undo ? ' taken back' : ''}` : e.kind === 'payout' ? `Paid to the family${e.part ? (e.final ? ' · final part' : ` · part ${e.part}`) : ''}` : `${e.dir === 'in' ? 'Other money in' : 'Money out'}${e.undo ? ' undone' : ''}`);
  // The record numbers, small and grey under it (a correction names its entry in the bold line).
  const codes = (e) => (e.kind === 'correction' ? '' : e.kind === 'payment' ? `${e.ref} · ${e.bp}` : e.kind === 'credit' ? e.bp : e.ref);
  // 2.91.1, the review of #356: green only when money came in (+); an undo of money in takes it back out, so it is not green.
  const row = (e) => moneyRow({ title: what(e), amount: sign(e), cls: sign(e).startsWith('+') ? 'ok' : '', acts: undoBtn(e) ? `<div class="row">${undoBtn(e)}</div>` : '',
    sub: [codes(e), `${fmtDate(e.day)}${e.dayWas ? ` (corrected, was ${fmtDate(e.dayWas)})` : ''}`, e.note, e.by && (e.recordedBy ? `${e.recordedBy}, confirmed by ${e.by}` : e.by)].filter(Boolean).join(' · ') });
  // 2.106.0: an entry that was taken back shows under the one that took it back, in one box: together they are R0.
  const pair = ({ e, back }) => (back ? `<div class="lgpair">${row(e)}<p class="lgof">It takes back this entry:</p>${row(back)}</div>` : row(e)), rows = pairedEntries(r.entries);
  const wait = (o) => moneyRow({ title: `${o.dir === 'in' ? 'Money in' : 'Money out'}: ${o.reason}`, amount: R(o.amount), sub: `${o.no} · ${fmtDate(o.day)} · ref ${o.bankRef} · recorded by ${o.recordedBy}${o.own ? '. You confirm this one alone; it is kept in the log as confirmed alone by a super admin' : ''}`,
    // 2.92.6, checks made simple: Approvals is the one place for a yes. Confirm and Reject are on its row there (the same rules: a
    // different full admin, or a super admin alone; Reject with a reason); the ledger lists them, with one link.
    acts: o.mine ? '<span class="chip warn">Another admin confirms</span>' : '' });
  const others = otherMoney(r.entries), fees = cashFeesIn(r.entries);
  const checkHtml = c.ok
    ? '<p class="msg ok">Every confirmed payment, payout to a family, other money and refund is in the ledger.</p>'
    : `<div class="card"><p class="msg err"><b>The ledger does not match the payments yet.</b></p><p class="muted">${c.missing.length ? `${c.missing.length} not in the ledger yet. ` : ''}${c.wrong.length ? `${c.wrong.length} with a different amount: ${esc(c.wrong.join(', '))}. ` : ''}${c.extra.length ? `${c.extra.length} for a payment or request that is not confirmed or paid: ${esc(c.extra.join(', '))}.` : ''}</p>
      ${S.me.owner && c.missing.length ? '<button class="btn" type="button" id="lg-fill">Add the earlier money to the ledger</button>' : ''}</div>`;
  view(`<section>${backMoney()}<h1>Money ledger</h1>
    <p class="muted">Every rand that came into the fund or went out. Nothing here is ever changed or deleted: a mistake is put right with a new entry.</p>
    <div class="wkgrid"><div class="wk"><div class="wkl">Balance (in less out)</div><div class="wkv">${R(t.balance)}</div></div>
      <div class="wk"><div class="wkl">Held for members (paid ahead)</div><div class="wkv">${R(r.held)}</div></div>${r.early > 0 ? `<div class="wk"><div class="wkl">Kept for Help to finish (members' early help)</div><div class="wkv">${R(r.early)}</div></div>` : ''}
      <div class="wk"><div class="wkl">Money in</div><div class="wkv">${R(t.in)}</div></div><div class="wk"><div class="wkl">Money out</div><div class="wkv">${R(t.out)}</div></div></div>
    ${checkHtml}${pot ? potCard(pot) : ''}${boost && boost.list.length ? boostCard(boost) : ''}
    ${r.waiting.length ? `<h2 class="sec">${aloneNow() ? 'Waiting to be confirmed' : 'Waiting for a second admin'} <small>${r.waiting.length}</small></h2><div class="card aplist">${r.waiting.map(wait).join('')}
      <button class="link inl" type="button" data-go="inbox" data-tab="othermoney">Confirm or reject in Approvals</button></div>` : ''}
    <div class="tabs mtab" role="group" aria-label="Show"><button type="button" data-lv="entries" class="${m === 'entries' ? 'on' : ''}" aria-pressed="${m === 'entries'}">Entries</button><button type="button" data-lv="other" class="${m === 'other' ? 'on' : ''}" aria-pressed="${m === 'other'}">Other money</button><button type="button" data-lv="month" class="${m === 'month' ? 'on' : ''}" aria-pressed="${m === 'month'}">By month</button></div>
    <div id="lg-month"${m === 'month' ? '' : ' class="hide"'}>${monthHtml(r.entries)}</div>
    <div id="lg-other"${m === 'other' ? '' : ' class="hide"'}><h2 class="sec">Other money <small>${others.length}, newest first</small></h2>
      <p class="muted">Money in or out that is not a member's payment. An entry that can be undone has an Undo button under it.</p>${feeFold(fees)}
      <div class="card aplist">${others.length ? pairedEntries(others).map(pair).join('') : '<p class="muted">No other money in the ledger yet.</p>'}</div></div>
    <div id="lg-entries"${m === 'entries' ? '' : ' class="hide"'}>
    <h2 class="sec">Where it came from and went</h2><div class="card">${kv([['Joining fees', R(t.reg)], ['Contributions', R(t.contrib)], ['Paid ahead', R(t.ahead)],
      ['More (or less) than was due', t.extra ? R(t.extra) : ''], ['Cash deposit fees', t.cashFees ? R(t.cashFees) : ''], ['Other money in', t.otherIn ? R(t.otherIn) : ''], ['Paid to families', R(t.payouts)], ['Other money out', R(t.otherOut)]])}</div>
    <h2 class="sec">Entries <small>${t.count}, newest first</small></h2>
    <div class="card aplist">${rows.length ? rows.slice(0, shown).map(pair).join('') : '<p class="muted">Nothing in the ledger yet.</p>'}</div>
    ${rows.length > shown ? '<button class="btn alt" type="button" id="lg-more">Show more</button>' : ''}</div>
    <details class="card fold"><summary><h2>Record other money</h2></summary>
      <p class="muted">For money in or out that is not on a bank statement and not a member's payment or a family's payout: cash costs, corrections. A line on a bank statement (costs, bank charges, bank interest) is booked with Money out, in Bank and app. ${aloneNow() ? 'It counts once you, or a different admin, confirm it.' : 'A different admin confirms it before it counts.'}</p>
      <label>In or out<select id="lg-dir"><option value="out">Money out</option><option value="in">Money in</option></select></label>
      <label>Amount (R, with cents if any, for example 12.50)<input id="lg-amt" inputmode="decimal"></label><label>Date (as on the bank statement)<input id="lg-day" type="date"></label>
      <label>What was it for?<input id="lg-why" maxlength="120" placeholder="e.g. Admin costs"></label><label>Reference on the bank statement<input id="lg-ref" maxlength="60"></label>
      <button class="btn" type="button" id="lg-add">${aloneNow() ? 'Save: then confirm it in Approvals' : 'Save: a different admin confirms'}</button></details>
    ${r.entries.length ? '<button class="btn alt" type="button" id="lg-csv">Download for Excel</button>' : ''}</section>`);
  S.keep = () => ({ shown }); // 2.95.1: Back shows as many entries as before
  const again = () => ledgerView(shown);
  $('app').querySelectorAll('[data-lv]').forEach((b) => { b.onclick = () => {
    S.ledgerMode = b.dataset.lv;
    $('app').querySelectorAll('[data-lv]').forEach((x) => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); });
    $('lg-month').classList.toggle('hide', S.ledgerMode !== 'month'); $('lg-other').classList.toggle('hide', S.ledgerMode !== 'other'); $('lg-entries').classList.toggle('hide', S.ledgerMode !== 'entries');
  }; });
  $('lg-add').onclick = async () => {
    // 2.100.0: the amount as people type it ("R75.00", "75,00", "1 500"); loaded on the tap (bankcsv.js is not needed at start).
    let centsOf; try { ({ centsOf } = await import('./bankcsv.js')); } catch (e) { return toast(e); }
    const c = centsOf($('lg-amt').value);
    if (!(c > 0)) { toast('Type the amount in rand, for example 75 or 12.50.', 'hint'); $('lg-amt').focus(); return; }
    run('adminOtherAdd', { dir: $('lg-dir').value, amount: c / 100, day: $('lg-day').value, reason: $('lg-why').value, bankRef: $('lg-ref').value }, 'Saving…')
    .then((x) => { S.waitMoney = null; toast(`${x.no} saved. ${aloneNow() ? 'Confirm it in Approvals.' : 'A different admin confirms it in Approvals.'}`, aloneNow() ? 'done' : 'sent'); again(); }, (e) => toast(e));
  };
  wireOtherUndo($('app'), again);
  if ($('lg-more')) $('lg-more').onclick = () => ledgerView(shown + LEDGER_PAGE, 'entries');
  if ($('lg-csv')) $('lg-csv').onclick = () => downloadCsv('money-ledger', ['Date', 'Entry', 'In or out', 'Amount', 'Reference', 'BP', 'Joining fee', 'Contributions', 'Paid ahead', 'More or less than due', 'Note', 'Confirmed by'],
    r.entries.map((e) => [e.day, e.id, e.dir === 'in' ? 'In' : 'Out', e.amount, e.ref, e.bp, ...(e.parts ? [e.parts.reg, e.parts.contrib, e.parts.ahead, e.parts.extra] : ['', '', '', '']), e.note, e.by]));
  if ($('lg-fill')) $('lg-fill').onclick = async () => {
    let d; try { d = await run('adminLedgerBackfill', { dry: true }, 'Checking…'); } catch (e) { return toast(e); }
    const ok = await askText('Add the earlier money', { label: `This adds ${d.payments} confirmed payment${d.payments === 1 ? '' : 's'} (${R(d.totals.in)} in) and ${d.payouts} payout${d.payouts === 1 ? '' : 's'} (${R(d.totals.out)} out)${d.skipped.length ? `. Paid requests without an amount are left out: ${d.skipped.join(', ')}` : ''}. Type ADD to go ahead.`, ok: 'Add to the ledger' });
    if (!ok) return;
    if (ok.trim().toUpperCase() !== 'ADD') return toast('Nothing was added.', 'hint');
    run('adminLedgerBackfill', {}, 'Adding…').then((x) => { toast(`${x.added} entries added.`, 'done'); again(); }, (e) => toast(e));
  };
}

/** Screen names as people know them (for More numbers). */
const SCREEN_NAME = { home: 'Home', signin: 'Sign in', popia: 'Privacy', privacy: 'Privacy notice', family: 'My family', pay: 'Pay', report: 'Report a death', status: 'Check a request', find: 'Find', join: 'Join',
  link: 'Link sign-in', newcode: 'New code', todo: 'To do', member: 'Member page', reg: 'Joining fees', nofam: 'No family list', calls: 'Money', log: 'Activity log', add: 'Add a member', admins: 'Admins', send: 'WhatsApp', week: 'Weekly summary',
  dups: 'Listed twice', deposits: 'Bank deposits', ledger: 'Money ledger', errors: 'Problems', usage: 'Insights', ideas: 'Ideas', pin: 'My PIN', popiastats: 'Privacy and rules', bank: 'Bank statement', notice: 'Member notice', tools: 'Fix the money', fixmoney: 'Bank and app: checks on all records', bankgap: 'Bank and app', cash: 'Cash paid in together', payers: 'Who pays for whom', othertools: 'Other tools', othertasks: 'Confirm with one tap', paused: 'Paused', helpcell: 'Help number', how: 'How-to videos', picture: 'Picture', look: 'Colours and writing', more: 'More', help: 'Help',
  quick: 'Record a payment', reconcile: 'Bank statement check', report: 'Monthly report' };
const REASON_HINT = { noMember: ['No such member', 'Check the BP number: it may be mistyped, or the person has left.'], cell: ['Cellphone does not match', 'Update the member\'s number on their page.'],
  code: ['Wrong code', 'Give the member a new secret code.'], blocked: ['Blocked after too many tries', 'Wait an hour, or give a new secret code.'] };
/** The weekly sign-in summary (adminWeekly) as boxes: one per "Label: value" line; "12 of 300" gets a bar. */
function weekBoxes(text) {
  const rows = text.split('\n').slice(1).map((l) => l.match(/^([^:]+):\s*(.+)$/)).filter((m) => m && !/^Admin page$/.test(m[1]));
  const cell = (m) => { const f = m[2].match(/^(\d+) of (\d+)(.*)$/);
    return f ? `<div class="wk"><div class="wkl">${esc(m[1])}</div><div class="wkv">${esc(f[1])} <small>of ${esc(f[2])}${esc(f[3])}</small></div><div class="bar"><i style="width:${Math.round(100 * f[1] / Math.max(1, f[2]))}%"></i></div></div>`
      : `<div class="wk"><div class="wkl">${esc(m[1])}</div><div class="wkv">${esc(m[2])}</div></div>`; };
  return `<div class="wkgrid">${rows.map(cell).join('')}</div>`;
}
/** Problems and refused requests (the latest 100), as the separate Problems screen showed them before 2.9.0. */
function problemsHtml(rows) {
  const sys = rows.filter((r) => r.kind === 'error' || r.kind === 'browser' || (!r.kind && !r.code)).length, ref = rows.length - sys;
  const TAG = { 'permission-denied': 'Not allowed', unauthenticated: 'Signed out', 'invalid-argument': 'Bad details', 'failed-precondition': 'Rule', 'resource-exhausted': 'Locked', 'not-found': 'Not found', 'already-exists': 'Already there', internal: 'System error', browser: 'Seen on the page' };
  return `<details class="card fold" id="ins-prob"><summary><h2>Problems <span class="chip ${sys ? 'warn' : 'ok'}">${sys ? `${sys} ${sys === 1 ? 'error' : 'errors'} · ` : ''}${ref} refused</span></h2></summary>
    <p class="muted">Members and admins were shown a friendly message each time. "Not allowed" is usually a wrong BP number, cellphone or secret code, or a sign-in that ran out. A "System error" is a fault: tell a super admin if it keeps coming back. Nothing here includes codes or PINs.</p>
    ${rows.length ? rows.map((r) => `<div class="urow"><span><b>${esc(fmtWhen(r.at))}</b> · ${esc(TAG[r.code] || (r.kind === 'error' ? 'System error' : 'Refused'))}${r.fn ? ' · ' + esc(r.fn) : ''}<br>
      <span class="muted">${esc(r.who || '')}${r.what ? ' · ' + esc(r.what) : ''}<br>${esc(r.message || '')}</span></span></div>`).join('') : '<p class="muted">Nothing yet. All good.</p>'}</details>`;
}
/**
 * More numbers (2.32.0: the fold at the end of This week, week.js; was Insights, its own page since 2.9.0, with the problems list):
 * sign-ins, self-service, funnels, the most used screens, the admins' workload, busy hours, refusals and problems. The owner only:
 * the server answers adminInsights for the owner. Counts only; the only names are admins' names in the workload card.
 */
export async function moreNumbersHtml() {
  const [r, wk, errs] = await Promise.all([run('adminInsights', {}, false),
    run('adminWeekly', {}, false).catch(() => null),
    getDocs(query(collection(db, sp() + '/errors'), orderBy('at', 'desc'), limit(100))).then((x) => x.docs.map((d) => d.data()), () => [])]);
  // Chart labels stay short ("1 Dec") so eight bars fit a phone; every other date uses the one format (fmt.js).
  const wkd = (w) => new Date(w + 'T12:00:00').toLocaleDateString('en-ZA', { day: 'numeric', month: 'short' });
  const dy = (d) => fmtDate(d);
  const row = (l, v, note) => `<div class="urow"><span>${esc(l)}${note ? `<br><span class="muted">${esc(note)}</span>` : ''}</span><b>${esc(v)}</b></div>`;
  const hbars = (list) => { const max = Math.max(1, ...list.map((x) => x.n)); return list.length ? list.map((x) => `<div class="hb"><span class="hbl">${esc(SCREEN_NAME[x.screen] || x.screen)}</span><span class="hbt"><i style="width:${Math.max(3, Math.round(100 * x.n / max))}%"></i></span><b>${x.n}</b></div>`).join('') : '<p class="muted">No data yet. Counting started on 25 Nov 2026.</p>'; };
  const u = r.used, si = r.signIn, ss = r.selfService, fu = r.funnels, ad = r.admins;
  const reasons = Object.entries(si.reasons).filter(([, n]) => n).sort((a, b) => b[1] - a[1]);
  const fun = (name, f) => row(name, `${f.opened} opened, ${f.sent} sent`, f.opened ? `${Math.round(100 * f.sent / f.opened)}% of those who opened it sent something` : 'No one opened it this week');
  const hrs = (h) => `${String(h).padStart(2, '0')}`;
  const maxBusy = Math.max(1, ...r.busy);
  const busySvg = `<svg class="chart" viewBox="0 0 320 120" role="img" aria-label="Admin actions by hour of day">${r.busy.map((n, h) => { const bh = Math.round(80 * n / maxBusy), x = 8 + h * 12.5; return `<rect x="${x}" y="${96 - bh}" width="9" height="${Math.max(bh, 1)}" rx="2" class="bar1"/>${h % 3 === 0 ? `<text x="${x + 4.5}" y="112" text-anchor="middle" class="ax">${hrs(h)}</text>` : ''}`; }).join('')}</svg>`;
  return `<p class="muted">Counts only. The only names are admins' names in the workload card.</p>
    ${wk && wk.text ? `<div class="card"><h2>Sign-ins this week</h2>${weekBoxes(wk.text)}</div>` : ''}
    <div class="card"><h2>Members using the app</h2>
      <div class="ring-row">${ring(u.ever)}<div><div class="n">${u.everN} of ${u.active}</div><div class="l">have signed in at least once</div></div></div>
      ${row('Signed in the last 7 days', u.last7 + '%', `${u.last7N} of ${u.active} active members`)}${row('Signed in today', u.today + '%')}
      <h3 class="ch">Share who signed in, by week</h3>${barsSvg(u.trend.map((t) => ({ l: wkd(t.week), v: t.share })), (v) => v + '%')}</div>
    <div class="card"><h2>Sign-in health</h2>
      ${row('Success rate this week', si.ok + si.fail ? si.ratePct + '%' : 'No data yet', `${si.ok} worked, ${si.fail} did not`)}
      ${reasons.length ? reasons.map(([k, n]) => row(REASON_HINT[k][0], n, REASON_HINT[k][1])).join('') : '<p class="muted">No failed sign-ins this week.</p>'}</div>
    <div class="card"><h2>Self-service</h2>
      <h3 class="ch">Payments sent by members, per week</h3>${barsSvg(ss.weeks.map((w) => ({ l: wkd(w.week), v: w.members })))}
      <h3 class="ch">Payments recorded by admins, per week</h3>${barsSvg(ss.weeks.map((w) => ({ l: wkd(w.week), v: w.admins })))}
      <h3 class="ch">Death reports sent online, per week</h3>${barsSvg(ss.deathReports.map((w) => ({ l: wkd(w.week), v: w.n })))}</div>
    <div class="card"><h2>Funnels this week</h2>${fun('Opened Pay, then sent proof', fu.pay)}${fun('Opened Report, then sent a request', fu.report)}</div>
    <div class="card"><h2>Most used screens, 7 days</h2><h3 class="ch">Members</h3>${hbars(r.screens.m)}<h3 class="ch">Admins</h3>${hbars(r.screens.a)}</div>
    <div class="card"><h2>Admin workload</h2>
      ${row('Typical time to confirm a payment', ad.medianHoursToConfirm == null ? 'No data yet' : ad.medianHoursToConfirm + ' hours', 'Proof sent to confirmed (median)')}
      ${row('Oldest item waiting in To do', ad.oldestWaitingHours == null ? 'Nothing waiting' : ad.oldestWaitingHours >= 48 ? Math.round(ad.oldestWaitingHours / 24) + ' days' : ad.oldestWaitingHours + ' hours')}
      ${ad.workload.length ? ad.workload.map((w) => `<h3 class="ch">${esc(w.name)}</h3><div class="card tbl"><table class="t"><thead><tr><th align="left">Day</th><th align="right">Approved</th><th align="right">Confirmed</th><th align="right">Cash</th><th align="right">Keyed in</th></tr></thead><tbody>${w.days.map((d) => `<tr><td>${esc(dy(d.day))}</td><td align="right">${d.approvals}</td><td align="right">${d.confirmed}</td><td align="right">${d.cash}</td><td align="right">${d.keyed}</td></tr>`).join('')}</tbody></table></div>`).join('') : '<p class="muted">No admin actions in the last 7 days.</p>'}</div>
    <div class="card"><h2>Busy hours</h2><p class="muted">Admin actions by hour of day (South African time), last 14 days.</p>${busySvg}</div>
    <div class="card"><h2>Top refusals this week</h2>${r.refusals.length ? r.refusals.map((x) => row(x.message, x.n)).join('') : '<p class="muted">Nothing was refused this week.</p>'}</div>
    ${problemsHtml(errs || [])}
    <p class="muted ver">Version ${esc(r.version)}. Page counts began on 25 Nov 2026, so earlier days show no data.</p>`;
}
export function pinView() {
  view(`<section>${backMore()}<h1>Change my PIN</h1><div class="card"><p>Your PIN is for signing in with your name. Use 6 to 8 digits and keep it private.</p>
    <label for="pn-o">Current PIN (leave empty if you have never had one)</label><input id="pn-o" type="password" inputmode="numeric" autocomplete="current-password" maxlength="8">
    <label for="pn-n">New PIN</label><input id="pn-n" type="password" inputmode="numeric" autocomplete="new-password" maxlength="8">
    <label for="pn-c">New PIN again</label><input id="pn-c" type="password" inputmode="numeric" autocomplete="new-password" maxlength="8">
    <div class="msg err" id="pn-e" role="alert"></div><button class="btn" type="button" id="pn-go">Change my PIN</button></div></section>`);
  $('pn-go').onclick = () => {
    $('pn-e').textContent = '';
    if ($('pn-n').value !== $('pn-c').value) { $('pn-e').textContent = 'The two new PINs are not the same.'; return; }
    run('adminChangePin', { oldPin: $('pn-o').value, newPin: $('pn-n').value }, 'Saving…').then(() => { if (admin.pinToken) { toast('Your PIN is changed. Please sign in again.', 'done'); admin.signOut(); } else { toast('Your PIN is changed.', 'done'); doneTo('todo'); } }, (e) => { $('pn-e').textContent = e.message; });
  };
}
export async function popiaStatsView() {
  const here = stillHere();
  busy(true);
  let r = null;
  try { r = await run('adminPopiaStats', {}, false); } catch (e) { toast(e); } finally { busy(false); }
  if (!r || !here()) return;
  const what = r.rulesVersion ? 'the updated rules and the privacy notice' : 'the privacy notice';
  const msg = (m) => `Sawubona ${first(m.name)}. ${S.soc.name || 'Our group'}: please open the member page and accept ${what} for ${m.bp}. It takes one minute. Thank you!`;
  const rows = [['Privacy notice version', r.version]];
  if (r.rulesVersion) rows.push(['Rules version', r.rulesVersion], ['Accepted the rules', `${r.rulesAccepted} of ${r.active}`]);
  rows.push([r.rulesVersion ? 'Accepted both' : 'Active members who accepted', `${r.accepted} of ${r.active}`], ['On the waiting list', r.waiting]);
  const lacks = (m) => (r.rulesVersion && m.rules === false && m.privacy === false ? 'Rules and privacy' : r.rulesVersion && m.rules === false ? 'Rules' : 'Privacy');
  view(`<section>${backMore()}<h1>${r.rulesVersion ? 'Privacy and rules' : 'POPIA acceptance'}</h1><div class="card">${kv(rows)}
    <div class="bar"><i style="width:${r.active ? Math.round(100 * r.accepted / r.active) : 0}%"></i></div></div>
    ${rulesCard(r)}
    <div class="card"><h2>Admins</h2>${r.admins.map((a) => `<div class="urow"><span>${esc(a.name)}</span><span>${a.ok ? 'Accepted ' + esc(fmtDate(a.when)) : 'Not yet'}</span></div>`).join('')}</div>
    <h2 class="sec">Not accepted yet (${r.missing.length})</h2>
    ${r.missing.length ? r.missing.map((m) => `<div class="urow"><button class="item" type="button" data-bp="${esc(m.bp)}"><span class="nm">${esc(m.bp)} · ${esc(m.name)}</span><span class="muted">Still to accept: ${esc(lacks(m))}</span></button>${wa(m.cell, '') ? `<a class="mini" href="${esc(wa(m.cell, msg(m)))}" target="_blank" rel="noopener">Remind</a>` : ''}</div>`).join('') : empty('Everyone has accepted.')}</section>`);
  if ($('ru-go')) $('ru-go').onclick = (ev) => twoStep(ev.target, () => run('adminSetRulesVersion', {}, 'Saving…').then((x) => { S.soc.rulesVersion = x.rulesVersion; toast('Saved. Every active member who has not accepted these rules yet is asked at their next visit.', 'done'); popiaStatsView(); }, (e) => toast(e)));
}
/**
 * Ask every member to accept the updated rules (2.27.0, super admins only): saves the version of the rules box the member page shows
 * now (r.latestRules). Every active member who has not accepted it yet then sees the rules and privacy screen at their next visit.
 * Tap twice. Nothing is sent. 2.28.0: what is new comes from the server with the version (r.latestNew), so it never goes missing
 * when the rules change, and the waiting period start date the rules name (r.rulesWaitFrom) is checked against the society's.
 */
function rulesCard(r) {
  if (!superAdmin() || !r.latestRules) return '';
  const set = r.rulesSet || null;
  const wait = r.rulesWaitFrom ? (r.waitFrom === r.rulesWaitFrom
    ? `<p class="msg ok">Waiting period starts ${esc(fmtDate(r.waitFrom))} (More > Society settings), the same day the rules name.</p>`
    : `<p class="msg warn">The rules say the waiting period applies from ${esc(fmtDate(r.rulesWaitFrom))}, but More > Society settings says ${r.waitFrom ? esc(fmtDate(r.waitFrom)) : 'it is off'}. Check it before you ask members.</p>`)
    + (r.wait3From ? `<p class="msg ok">The rules also say: three months from ${esc(fmtDate(r.wait3From))}, the day in Society settings.</p>` : '') : '';
  if (r.rulesVersion === r.latestRules) {
    return `<div class="card"><h2>Updated rules</h2><p class="msg ok">Members are asked to accept the rules of ${esc(r.latestRules)}, the rules the member page shows now.</p>${wait}${set ? `<p class="muted">Saved by ${esc(set.by)}, ${esc(fmtWhen(set.at))}${set.was ? ` (it was ${esc(set.was)})` : ''}.</p>` : ''}</div>`;
  }
  return `<div class="card"><h2>Updated rules</h2><p class="msg warn">The member page shows new rules (${esc(r.latestRules)}). Members are asked to accept ${r.rulesVersion ? `the rules of ${esc(r.rulesVersion)}` : 'no rules yet'}.</p>
    ${r.latestNew ? `<p>${esc(r.latestNew)}</p>` : ''}${wait}
    <p class="muted">Members who accept now are recorded against the rules the page shows (${esc(r.latestRules)}) and are not asked again. First open the member page and check the rules. Then tap the button, best when no contribution is open: every other active member sees the rules and privacy screen at their next visit and must tick the rules again before paying, changing the family list or reporting a death. Nothing is sent to members.</p>
    <button class="btn" type="button" id="ru-go">Ask members to accept the updated rules</button></div>`;
}
export function noticeView() {
  const n = S.soc.notice;
  view(`<section>${backMore()}<h1>Notice to members</h1><div class="card"><p>A short message on every member’s home page, for example a meeting date or a reminder. Keep it short and friendly.</p>
    ${n ? `<div class="msg ntc"><b>Showing now</b><p style="margin:4px 0">${esc(n.text)}</p><span class="muted">${esc(n.by || '')} · ${esc(fmtWhen(n.at))}</span></div>` : '<p class="muted">No notice is showing.</p>'}
    <label for="nt-t">Notice</label><textarea id="nt-t" rows="4" maxlength="400" placeholder="e.g. Members meeting on Sunday 30 November at 14:00 at the community hall.">${esc(n ? n.text : '')}</textarea>
    <p class="muted" id="nt-c"></p><button class="btn" type="button" id="nt-go">Show to members</button>${n ? '<button class="btn bad" type="button" id="nt-rm">Remove the notice</button>' : ''}</div></section>`);
  const cnt = () => { $('nt-c').textContent = `${$('nt-t').value.length} of 400 characters`; }; $('nt-t').oninput = cnt; cnt();
  const save = (text, msg) => run('adminSetNotice', { text }, 'Saving…').then(() => { S.soc.notice = text ? { text, at: new Date(), by: S.me.name } : null; toast(msg, 'done'); noticeView(); }, (e) => toast(e));
  $('nt-go').onclick = () => { if ($('nt-t').value.trim()) save($('nt-t').value.trim(), 'Members now see this notice.'); };
  if ($('nt-rm')) $('nt-rm').onclick = (ev) => twoStep(ev.target, () => save('', 'Notice removed.'));
}
/** How-to videos for admins (made from made-up data: tests/demos/record.cjs). The member videos are on the member site. */
/** Change this when videos are recorded again: phones keep a played video for a week, and a new address is fetched at once (2.122.0). */
const HOW_R = 2122;
const HOW = [['a-payment', 'Check a payment', 48], ['a-line', 'One contribution at a time', 50], ['a-holds', 'Members on hold: talk to them', 84], ['a-extra', 'Give a member extra time', 67],
  ['a-cash', 'Record a payment', 61], ['a-slip', 'Record a proof from WhatsApp', 69], ['a-slip-save', 'Record a proof on Samsung or Huawei', 76], ['a-bank', 'Choose the bank statement', 74], ['a-bankgap', 'Bank and app: fix the gap', 176],
  ['a-fix', 'Lines on the wrong payment', 87], ['a-doubles', 'Undo a payment recorded twice', 80], ['a-restore', 'Restore a payment undone by mistake', 78], ['a-find', 'Find a member, or add one', 72],
  ['a-family', 'Approve a family change', 38], ['a-code', 'Send a member a sign-in link', 32], ['a-payout', 'Pay a family', 90], ['a-boost', 'Help to finish a family', 82],
  ['a-death', 'Approve a death report', 92], ['a-names', 'Names that do not match', 93], ['a-left', 'A member leaves or comes back', 101], ['a-kin', 'When the main member dies', 95],
  ['a-pot', 'The boost pot', 92], ['a-remind', 'Remind members who still owe', 92], ['a-early', 'Mark a payment as early help', 97], ['a-buddy', 'When a buddy pays for a member', 91]];
export function howView() {
  // 2.56.1 (item 20 of the admin review): a video fits the screen (style.css) and opens in view, shows the logo until it plays, and
  // Help to finish and the boost pot say when they are not switched on yet for this society.
  // 2.85.2: full admins also read how Claude's proposals work (who is A, who is B). 2.87.0: Approvals, all in one place.
  const site = S.soc.memberUrl || '', on = (k) => (S.soc[k] || {}).on === true, off = (f) => (f === 'a-boost' && !on('boost')) || (f === 'a-pot' && !on('pot'));
  view(`<section>${backMore()}<h1>How-to videos</h1><p class="muted">Short videos of the main tasks, with a voice and captions. Tap one to watch. The people and amounts are made up.</p>
    <div class="howlist">${HOW.map(([f, title, sec]) => `<details class="how"><summary><b>${esc(title)}${off(f) ? '<small class="muted"> · not switched on yet</small>' : ''}</b><span class="muted">${sec} s</span></summary>
      <video controls playsinline preload="none" poster="logo.jpg" width="360" height="720"><source src="how/${f}.mp4?r=${HOW_R}" type="video/mp4"></video></details>`).join('')}</div>
    ${full() ? `<div class="card"><h2>Approvals: everything from Claude in one place</h2><p>To do &gt; Approvals lists what Claude left for a person: its proposals, top-ups, bank line ties and repairs, payments recorded twice, flags, and its answers when you asked it to fix something. One line each: what, the BP and P numbers, the rands and why.</p>
    <p>Accept is the first admin (A). Confirm is a different full admin (B): tap Open on each line first, so its slip and bank line show there, then tick and tap Confirm ticked (at most 10 that change money in one tap, 25 in all). Turn down ticked takes one reason for all of them. The app checks every rule again for each line and says which went through and why the others did not.</p>
    <p>The admin Claude works for is never B, unless they are a super admin who confirms one of its proposals with a reason and the tick, and is held responsible (the owner's decision of 25 Dec 2026). Never A, or who recorded what it corrects, as B.</p>
    <p>What Claude did, with why and Put back, is under Money, Bank and app. Its switch and limits are in More, Society settings.</p>
    <p>"Ask Claude to fix this" is on a payment in To do and on a line in Money, Bank and app. Claude answers at its next run: a proposal in Approvals, or why it cannot. The old ways stay, under "Do it by hand instead".</p></div>` : ''}
    <div class="card"><h2>Videos for members</h2><p>Join, sign in, pay and see your payments, one contribution at a time, add family, report a death and follow the request, what to choose when support is on hold, and ask someone you trust to help.${on('boost') ? ' Help to finish is there too, while it is switched on.' : ''}${on('pot') ? ' The boost pot is there too, while it is switched on.' : ''} Members find them on the member site under "Help". Send a member the link when they are stuck.</p>
    ${site ? `<a class="btn alt" href="${esc(site)}" target="_blank" rel="noopener">Open the member site</a>` : ''}</div></section>`);
  document.querySelectorAll('details.how').forEach((d) => { d.ontoggle = () => { const v = d.querySelector('video'); if (d.open) { document.querySelectorAll('details.how[open]').forEach((o) => { if (o !== d) o.open = false; }); v.play().catch(() => {}); d.scrollIntoView({ block: 'start', behavior: 'smooth' }); } else v.pause(); }; });
}

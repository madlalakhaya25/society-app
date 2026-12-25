// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.56.0, Bank vs app (Money): the bank and the app over one saved statement, on one line ("Bank R36,238.82 · App R34,894.52 ·
// R1,344.30 to explain"), and what makes up the gap in groups, each with one button. The numbers come from the server (lib/bankgap.js,
// the same function as the nightly money check), so the groups always add up to the gap, to the cent. A tie is a note that a bank line
// holds a payment's money: it never moves money. The app ties the certain ones itself; likely ones are ticked and sent at once, and a
// different full admin approves them in one tap; Put back takes a tie off. Full admins only.
// 2.58.0 (R2): a fix button inside every group, so admins never leave the screen (bankfix.js shows them, bankacts.js wires them): tick
// lines and record them (one member, split across members, or 2 to 4 lines as one payment), park an unknown payer, restore, reject or
// correct money out, a paid date to the bank date, and the bank line keys once.
// 2.59.0 (R3): the statement can also be the CSV file from Capitec (bankcsv.js; checked the same way: every row read, and the balances
// add up to the cent, or nothing is kept and the row is named). Claude's tie suggestions are in the likely list, marked "Suggested by
// Claude" with its reason, for a person to tick and send. A likely tie the payer memory made has "Forget" (the app learned it wrongly).
// 2.71.0 (the owner: "cleaner ui on the buttons and money fixes", "bulk select"): each row is its date and who on the left, the amount
// on the right, and its actions as quiet links; each group has one filled button. The likely ties and the bank lines to record have a
// "Tick all" bar, and the button carries the count ("Tie 12 ticked"). Ticked lines that each show a member can be recorded each for
// its own member in one tap (each one a payment a different admin confirms, as the money check's "Record all"). No rule changed.
import { esc } from './format.js';
import { recordForm } from './record.js';
import { todoView } from './todo.js';
import { full, $, superAdmin } from './state.js';
import { busy, toast, view, backMoney, run, loading, waitSlot } from './shell.js';
import { askSure, askText, recDeps } from './todoitems.js';
import { pdfRows, saveOutLines, withSecond, statementOf } from './moneycheck.js';
import { parseStatement } from './reconcile.js';
import { icon } from './ui.js';
import { markSvg } from './beads.js';
import { tickHtml, tickButton, rowFixButtons, rowNote, keysHtml, tickable, tickedPlan, zeroApartHtml } from './bankfix.js';
import { tickBarHtml, tieLabel, wireTicks } from './ticks.js';
import { wireFixes } from './bankacts.js';
import { parseCsvStatement, isCsvFile } from './bankcsv.js';
import { byAppHtml, wireByApp, lookHtml, wireLook } from './autoties.js'; // 2.72.0: "N tied by the app", Ties to look at
import { paintCash } from './cashbatch.js'; // 2.72.0: cash batches, in their own card

/** Cents as "R1,344.30", always with the cents (the server sends cents, so nothing is rounded twice; as lib/banklines.js rands). */
export const rc = (c) => { const a = Math.abs(Math.round(Number(c) || 0)); return `R${String(Math.floor(a / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${String(a % 100).padStart(2, '0')}`; };
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "2026-12-01" as "1 Dec 2026" (short, for a phone). */
export const day = (d) => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(String(d || '')); return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}` : String(d || ''); };
/** The buttons of each group (what the group's one button does), or '' when the rows carry their own. */
const MAIN = {
  waiting: ['Confirm them in To do', 'go:todo:payments'],
  certain: ['Tie them now', 'tienow'],
  outBank: ['Book them in Fix the money', 'go:fixmoney'],
  outApp: ['Open the Money ledger', 'go:ledger'],
  notSaved: ['Upload the statement', 'upload'],
};
/** How far along the admins are, 0 to 100: the groups explained against all groups. */
export function shareExplained(g) {
  if (!g || !g.groups.length) return 100;
  return Math.round((g.groups.filter((x) => !x.fix).length / g.groups.length) * 100);
}
/** The statement's dates in words: "1 Dec 2026 to 20 Dec 2026". */
const span = (g) => `${day(g.from)} to ${day(g.to)}`;

export async function bankGapView(id) {
  if (!full()) return todoView();
  view(`<section>${backMoney()}<h1>Bank vs app</h1>${waitSlot()}<div id="bg-out">${loading('Adding up…')}</div>
    <input id="bg-f" type="file" accept="application/pdf,.pdf" class="sr-only" aria-label="Choose the statement PDF">
    <input id="bg-c" type="file" accept=".csv,text/csv,text/comma-separated-values" class="sr-only" aria-label="Choose the CSV file from Capitec"></section>`);
  $('bg-f').onchange = () => upload($('bg-f').files[0]);
  $('bg-c').onchange = () => upload($('bg-c').files[0]);
  let r;
  try { r = await run('adminBankGap', id ? { id } : {}, false); } catch (e) { $('bg-out').innerHTML = `<p class="msg err">${esc(e.message)}</p><button class="btn alt" type="button" id="bg-again">Try again</button>`; $('bg-again').onclick = () => bankGapView(id); return; }
  paint(r, id);
}

/** The red box when a statement is not kept (the reason names the line or row; never its words). */
const notKept = (msg) => $('bg-out').insertAdjacentHTML('afterbegin', `<div class="card warnbox" role="alert"><h2 class="hic">${icon('warn')}The statement was not kept</h2><p>${esc(msg)}</p></div>`);
/**
 * Read the statement on this phone (the PDF, or since 2.59.0 the CSV from Capitec) and keep every line (refused when the lines do not
 * add up from the opening to the closing balance).
 */
async function upload(file) {
  if (!file) return;
  let parsed;
  if (isCsvFile(file)) {
    try { parsed = parseCsvStatement(await file.text()); } catch (e) { return toast(e.message, 'err'); }
    if (parsed.error) return notKept(parsed.error);
  } else {
    try { parsed = parseStatement(await pdfRows(file)); } catch (e) { return toast(e.message, 'err'); }
    if (!parsed.lines.length) return toast('No transactions were found in that PDF.', 'err');
  }
  let r;
  try { busy(true, 'Saving the statement…'); r = await run('adminSaveBankLines', { statement: statementOf(parsed) }, false); } catch (e) {
    busy(false);
    notKept(e.message);
    return;
  } finally { busy(false); }
  // Its money-out lines too, for Fix the money, Money out (a line already saved is left as it is).
  await saveOutLines(parsed).catch(() => null);
  toast(`Statement kept: ${r.lines} lines${r.tied ? `, ${r.tied} tied by the app` : ''}${r.marked ? `, ${r.marked} payments waiting for a check are in the bank` : ''}.`);
  await bankGapView(r.id);
  if (r.warnings && r.warnings.length) $('bg-out').insertAdjacentHTML('afterbegin', `<div class="card warnbox" role="alert"><h2 class="hic">${icon('warn')}This statement does not carry on from the last one</h2>${r.warnings.map((w) => `<p>${esc(w)}</p>`).join('')}<p class="muted">Check that no statement is missing, and that the balance was not changed.</p></div>`);
}

/** 2.75.0: a cash deposit row or tie says so (depositmatch.js). */
const CASH_CHIP = '<span class="chip info cdchip">Cash deposit</span>';
/** A number or code that must not break over two lines ("P-0503", "BP-0101"). */
const nw = (t) => `<span class="nw">${esc(t)}</span>`;
/**
 * One row of a group (2.71.0): its tick (lines that can be recorded), the date and who on the left, the amount on the right, the bank's
 * words and why, then its actions as quiet links. The group's one filled button is above the rows.
 */
function rowHtml(gid, x, i) {
  const who = [x.bp, ...(x.refs || [])].filter(Boolean).map(nw).join(' · ');
  const btns = [];
  if (['unrecorded', 'unknown'].includes(gid) && x.keys.length === 1 && x.line) btns.push(`<button class="link inl" type="button" data-bgrec="${gid}:${i}">${gid === 'unknown' ? 'Record' : `Record for ${esc(x.bp)}`}</button>`);
  if (gid === 'unknown' && x.keys.length === 1) btns.push(`<button class="link inl" type="button" data-bgnote="${gid}:${i}">Add a note</button>`);
  if ((gid === 'app' || gid === 'differs') && x.keys.length === 1 && ['app', 'admin', 'robot'].includes(x.how)) btns.push(`<button class="link inl" type="button" data-bgback="${esc(x.keys[0])}">Put back</button>`);
  btns.push(...rowFixButtons(gid, x, i, { super: superAdmin() }));
  if (['notSeen', 'undone', 'differs', 'dateFar'].includes(gid) && x.bp) btns.push(`<button class="link inl" type="button" data-bp="${esc(x.bp)}">Open ${esc(x.bp)}</button>`);
  // 2.87.0: Ask Claude to fix this (a saved bank line, full admins): Claude answers in Approvals with a proposal, or why it cannot.
  if (full() && x.keys.length === 1 && /^L[0-9a-f]{16}$/.test(String(x.keys[0])) && !['out', 'app'].includes(gid)) btns.push(`<button class="link inl" type="button" data-askclaude="line" data-ref="${esc(x.keys[0])}">Ask Claude to fix this</button>`);
  const note = rowNote(gid, x, { super: superAdmin() }), tick = tickHtml(gid, x, i);
  return `<div class="bgrow mrow${tick ? '' : ' nt'}" data-bgrow="${gid}:${i}">${tick}<div class="mbody"><p class="mhead"><span>${nw(day(x.d))}${who ? ` · ${who}` : ''}${x.cash ? ` ${CASH_CHIP}` : ''}</span><b class="amt">${x.amount < 0 ? '−' : ''}${rc(x.amount)}</b></p>
    ${x.desc ? `<p class="muted mdesc">${esc(x.desc)}</p>` : ''}<p class="mwhy">${esc(x.why)}</p>${note ? `<p class="muted">${esc(note)}</p>` : ''}${btns.length ? `<div class="mcact mlinks">${btns.join('')}</div>` : ''}</div></div>`;
}

/**
 * The likely ties as a ticked list (weak ones, only the same amount on the same day, are not ticked). Claude's suggestions are added
 * (2.59.0: the whole tie, marked "Suggested by Claude" with its reason; when the app found the same tie, Claude's mark is added to it).
 */
export function likelyTies(r) {
  const g = r.gap, rows = new Map(), have = new Map();
  for (const grp of g.groups) for (const x of grp.rows) { x.keys.forEach((k) => rows.set(k, x)); (x.refs || []).forEach((n) => rows.set(n, x)); }
  const ties = g.ties.filter((t) => t.tier === 'likely').map((t) => ({ ...t, by: '' }));
  ties.forEach((t) => t.keys.forEach((k) => have.set(k, t)));
  for (const s of r.suggest || []) {
    const keys = s.keys || [s.key];
    if (!keys.every((k) => rows.has(k))) continue;
    const same = have.get(keys[0]);
    // 2.72.0: a match the money check sent ("From the money check") is shown the same way, but ticked only when the app found it too.
    const check = s.from === 'check';
    if (same && same.keys.join('+') === keys.slice().sort().join('+') && same.payNos.join('+') === s.payNos.slice().sort().join('+')) { if (check) same.check = true; else { same.claude = s.why || 'Claude read the statement'; same.strong = true; } continue; }
    // The app found another payment for this line: both are shown, Claude's unticked, so an admin chooses one.
    const other = keys.some((k) => have.has(k));
    ties.push({ keys, payNos: s.payNos, bank: keys.reduce((t, k) => t + Math.abs(rows.get(k).amount), 0), app: 0, why: other ? 'The app found another payment for this line: tick only one' : '',
      ...(check ? { check: true } : { claude: s.why || 'Claude read the statement' }), strong: !other && !check, by: '' });
  }
  return { ties, rows };
}
/**
 * The likely ties (2.71.0): a "Tick all" bar and the one button with the count first, then each tie: the payment and member with the bank
 * amount on the right, the bank line, why, and Forget when the payer memory made it. The whole tie is the tick's label (44 px or more).
 */
function likelyHtml(r) {
  const { ties, rows } = likelyTies(r);
  if (!ties.length) return '';
  const line = (k, many) => { const x = rows.get(k); return x ? `${esc(day(x.d))}${many ? ` · ${rc(x.amount)}` : ''}${x.desc ? ` · ${esc(x.desc)}` : ''}` : esc(k); };
  r.likely = ties;
  const why = (t) => [t.why ? esc(t.why) : '', t.claude ? `<b>Suggested by Claude:</b> ${esc(t.claude)}` : '', t.check ? '<b>From the money check:</b> a BP number or a name, within R5 and 10 days. Check it before you tick it.' : ''].filter(Boolean).join('<br>');
  // 2.88.2: a tie already asked (waiting for a second admin) has no tick box: it says who asked, and Tie the ticked ones skips it.
  ties.forEach((t) => { if (t.waiting) t.strong = false; });
  const shown = ties.slice(0, 100), n = shown.filter((t) => t.strong).length;
  return `<div class="bgties">${tickBarHtml('likely', shown.filter((t) => !t.waiting).length, n)}<button class="btn" type="button" id="bg-tieall"${n ? '' : ' disabled'}>${tieLabel(n)}</button>
    ${shown.map((t, i) => `<div class="bgtiebox"><label class="bgtie">${t.waiting ? '<span class="bgtick" aria-hidden="true"></span>' : `<input type="checkbox" data-bgtie="${i}"${t.strong ? ' checked' : ''}>`}
    <span class="mbody"><span class="mhead"><span><b>${t.payNos.map(nw).join(' + ')}</b>${t.bps && t.bps.length ? ` · ${t.bps.map(nw).join(', ')}` : ''}${t.cash ? ` ${CASH_CHIP}` : ''}</span><b class="amt">${rc(t.bank)}</b></span>
    <span class="muted mdesc">Bank: ${t.keys.map((k) => line(k, t.keys.length > 1)).join('<br>')}</span>${why(t) ? `<span class="mwhy">${why(t)}</span>` : ''}${t.waiting ? `<span class="apchip wait">${esc(t.waiting)}</span>` : ''}</span></label>
    ${t.mem ? `<div class="mlinks mind"><button class="link inl" type="button" data-bgforget="${i}" aria-label="Forget that this payer pays for ${esc(t.mem.bp)}">Wrong payer? Forget it</button></div>` : ''}</div>`).join('')}
    <p class="muted">A tie is a note that the bank line is this payment's money. No money moves. A different full admin approves them all in one tap, in To do, Needs your approval.</p></div>`;
}

function groupHtml(r, x) {
  const main = MAIN[x.id], open = x.fix && r.gap.fixGroups <= 2;
  const n = x.id === 'certain' ? r.gap.ties.filter((t) => t.tier === 'certain').length : 0;
  const [, go, tab] = main ? main[1].split(':') : [];
  const act = main && main[1].startsWith('go:') ? `data-go="${go}"${tab ? ` data-tab="${tab}"` : ''}` : main ? `data-bgmain="${main[1]}"` : '';
  // 2.71.0: the group's one button is filled while the group is to fix, and quiet (outlined) once it is explained.
  const btn = main && (x.id !== 'certain' || n) ? `<button class="btn${x.fix ? '' : ' alt'}" type="button" ${act}>${esc(x.id === 'certain' ? `Tie ${n} now` : main[0])}</button>` : '';
  // A certain or likely tie is a bank line and a payment (two rows): counted, and for certain shown, by its bank line.
  const ties = x.id === 'certain' || x.id === 'likely' ? r.gap.ties.filter((t) => t.tier === x.id).length : 0;
  const shown = (x.id === 'certain' ? x.rows.filter((row) => row.keys.length) : x.rows).slice(0, 20);
  const chip = ties ? `${ties} ${ties === 1 ? 'tie' : 'ties'}` : `${x.count} · ${x.net < 0 ? '−' : ''}${rc(x.net)}`;
  return `<details class="card fold bggrp" data-bggrp="${x.id}"${open ? ' open' : ''}><summary><h2>${esc(x.title)} <small class="chip ${x.fix ? 'warn' : 'ok'}">${chip}</small></h2></summary>
    <p>${esc(x.todo)}</p>${x.id === 'likely' ? likelyHtml(r) : ''}${btn}${tickButton(x.id, shown.filter((row) => tickable(x.id, row)).length)}
    ${x.id === 'likely' ? '' : shown.map((row, i) => rowHtml(x.id, row, i)).join('')}
    ${x.id !== 'likely' && x.id !== 'certain' && x.rows.length > shown.length ? `<button class="btn alt" type="button" data-bgall="${x.id}">Show all ${x.rows.length + (x.more || 0)}</button>` : ''}</details>`;
}

function paint(r, id) {
  const g = r.gap, box = $('bg-out');
  if (!g) {
    box.innerHTML = `<div class="card"><p class="bgbig">No bank statement saved yet.</p><p class="muted">Download the statement from Capitec (PDF) and choose it here. It is read on this phone; every line is kept, for admins only.</p><label for="bg-f" class="btn">Choose the statement PDF</label><label for="bg-c" class="link inl">Or the CSV file from Capitec</label></div>`;
    return;
  }
  const head = g.head, pct = shareExplained(g);
  const fix = g.groups.filter((x) => x.fix), ok = g.groups.filter((x) => !x.fix);
  box.innerHTML = `<div class="card bghead${head.ok && (g.apart || !fix.length) ? ' ok' : ''}">
      ${g.apart ? `<p class="bgnums">Bank <b>${rc(g.bank)}</b> · App <b>${rc(g.app)}</b></p><p class="bgbig">${rc(g.apart)} ${head.ok ? 'apart, all explained' : 'to explain'}</p>`
    : zeroApartHtml(g, fix.length, rc, fix.length ? '' : markSvg())}
      ${g.apart ? `<div class="bgbar" role="img" aria-label="${esc(head.left)}"><span style="width:${pct}%"></span></div><p class="muted">${esc(head.left)}</p>` : ''}
      ${byAppHtml(g)}
      <p class="muted">Statement ${esc(span(g))}.</p>
      ${r.statements.length > 1 ? `<label for="bg-st">Statement</label><select id="bg-st">${r.statements.map((s) => `<option value="${esc(s.id)}"${s.id === g.id ? ' selected' : ''}>${esc(`${day(s.from)} to ${day(s.to)}`)}${s.lines ? '' : ' (lines not saved)'}</option>`).join('')}</select>` : ''}
      <label for="bg-f" class="btn alt">Upload a newer statement (PDF)</label><label for="bg-c" class="link inl">Or its CSV file</label></div>
    <details class="card fold"><summary><h2>How this works</h2></summary><p>Bank is the statement's closing balance. App is its opening balance plus what the app recorded in its dates.</p><p>The bank and the app should go up by the same amount over a statement. When they do not, the difference is split into groups. Each group says what it is and has one button to fix it.</p><p>"To fix" groups need an admin. "Explained" groups are fine as they are (a date in another statement, a bank fee, a note an admin saved).</p><p>A tie says which payment a bank line is. It never moves money and never confirms a payment. The app ties a line itself only when it is certain: the amount, the BP number (or a payer you linked) and the dates agree and nothing else fits; or the same member paid the same amount more than once and the lines and payments pair up in date order; or a cash batch's code and exact total are on the line. Put back takes a tie off; the app then leaves that line to you. A super admin can switch this off.</p><p>Tick all ticks every line in a list; the button says how many are ticked. Each ticked line still goes through the same steps and the same approvals as one on its own.</p><p>The app also suggests ties from a member's cellphone number in the reference, from what was read on the slip, and from payers it has seen before in ties you approved. These are only "likely": two admins decide. If it learned a payer wrongly, tap "Wrong payer? Forget it".</p><p>Cash deposits (marked "Cash deposit") are looked for on the slip's date, one day either side, at exactly the slip's amount. The app ties one itself only when the BP number or the reference typed on the slip is in the line and nothing else fits. The depositor's name, or the times on several slips of the same amount and day (the bank lists a day's lines in order), only suggest a tie: two admins decide.</p><p>Claude can only suggest ties ("Suggested by Claude"). It never ties, approves or confirms anything.</p><p>The statement can be the PDF or the CSV file from the Capitec app. Either way it is kept only when every line adds up to the cent.</p></details>
    ${fix.length ? `<h2 class="sec">To fix <small>${fix.length}</small></h2>${fix.map((x) => groupHtml(r, x)).join('')}` : `<p class="msg ok">Nothing to fix.</p>`}
    ${ok.length ? `<h2 class="sec">Explained <small>${ok.length}</small></h2>${ok.map((x) => groupHtml(r, x)).join('')}` : ''}
    <div id="bg-cash"></div>${lookHtml()}
    ${superAdmin() ? keysHtml() : ''}`;
  wire(r, id);
}

function wire(r, id) {
  const box = $('bg-out'), g = r.gap, again = () => bankGapView(g.id || id);
  const grp = (gid) => g.groups.find((x) => x.id === gid);
  if ($('bg-st')) $('bg-st').onchange = () => bankGapView($('bg-st').value);
  box.querySelectorAll('[data-bgmain]').forEach((b) => { b.onclick = async () => {
    const what = b.dataset.bgmain;
    if (what === 'upload') return $('bg-f').click();
    if (what === 'tienow') {
      try { const t = await run('adminAutoTie', {}, 'Tying…'); toast(`${t.tied} tied (${rc(t.amount)}).`); } catch (e) { return toast(e.message, 'err'); }
      return again();
    }
  }; });
  box.querySelectorAll('[data-bgall]').forEach((b) => { b.onclick = () => {
    const x = grp(b.dataset.bgall); if (!x) return;
    b.closest('details').querySelectorAll('.bgrow').forEach((e) => e.remove());
    b.insertAdjacentHTML('beforebegin', x.rows.map((row, i) => rowHtml(x.id, row, i)).join(''));
    b.remove(); wireRows(r, again);
  }; });
  box.querySelectorAll('[data-bgforget]').forEach((b) => { b.onclick = async () => {
    const t = r.likely[Number(b.dataset.bgforget)]; if (!t || !t.mem) return;
    if (!(await askSure(`Forget that this payer pays for ${t.mem.bp}? The app learned it from ties you approved. It will not suggest it again from those bank lines. Ties already made stay, and no money moves.`, 'Forget it'))) return;
    run('adminPayerForget', { key: t.mem.key, bp: t.mem.bp }, 'Saving…').then(() => { toast('Forgotten.'); again(); }, (e) => toast(e.message, 'err'));
  }; });
  const tb = box.querySelector('[data-bggrp="likely"] .bgties'); // 2.71.0: Tick all, and the count on the button
  if (tb) wireTicks(tb, 'likely', '[data-bgtie]', (n) => { const b = $('bg-tieall'); if (b && !b.dataset.sent) { b.textContent = tieLabel(n); b.disabled = !n; } });
  if ($('bg-tieall')) $('bg-tieall').onclick = async () => {
    const ticked = [...box.querySelectorAll('[data-bgtie]')].filter((c) => c.checked).map((c) => r.likely[Number(c.dataset.bgtie)]).filter(Boolean);
    if (!ticked.length) return toast('Tick the ties that are right first.', 'err');
    const amount = ticked.reduce((t, x) => t + Math.abs(x.bank || 0), 0);
    if (!(await askSure(`Tie ${ticked.length} bank ${ticked.length === 1 ? 'line' : 'lines'} (${rc(amount)}) to their payments? A different full admin approves them in one tap. No money moves.`, `Ask to tie ${ticked.length}`))) return;
    try {
      const a = await run('adminTieAsk', { ties: ticked.map((t) => ({ keys: t.keys, payNos: t.payNos })), reason: `Bank vs app, statement ${span(g)}` }, 'Sending…');
      toast(`Sent: ${a.asked} ${a.asked === 1 ? 'tie' : 'ties'} wait for a different full admin (To do, Needs your approval).${a.refused && a.refused.length ? ` ${a.refused.length} not sent: ${a.refused[0].why}.` : ''}`);
      $('bg-tieall').disabled = true; $('bg-tieall').dataset.sent = '1';
    } catch (e) { toast(e.message, 'err'); }
  };
  wireRows(r, again);
  wireByApp(again, r.gap); wireLook(again); paintCash(again); // 2.72.0
}

function wireRows(r, again) {
  const box = $('bg-out'), g = r.gap;
  const rowOf = (code) => { const [gid, i] = code.split(':'); const x = g.groups.find((y) => y.id === gid); return x ? x.rows[Number(i)] : null; };
  box.querySelectorAll('[data-bgback]').forEach((b) => { b.onclick = async () => {
    if (!(await askSure('Put this bank line back? Its tie is taken off, and the app will not tie it by itself again. No money moves.', 'Put back'))) return;
    run('adminTiePutBack', { key: b.dataset.bgback }, 'Saving…').then(() => { toast('Put back.'); again(); }, (e) => toast(e.message, 'err'));
  }; });
  box.querySelectorAll('[data-bgnote]').forEach((b) => { b.onclick = async () => {
    const x = rowOf(b.dataset.bgnote); if (!x) return;
    const note = await askText('What is this bank line?', { label: `${rc(x.amount)} · ${x.desc}. Your note is kept, and the line moves to Explained.`, ok: 'Save note' });
    if (!note) return;
    run('adminSettleLines', { lines: [{ key: x.keys[0], d: x.d, desc: x.desc, amount: x.amount / 100, note }] }, 'Saving…').then(() => { toast('Saved.'); again(); }, (e) => toast(e.message, 'err'));
  }; });
  box.querySelectorAll('[data-bgrec]').forEach((b) => { b.onclick = () => {
    const x = rowOf(b.dataset.bgrec); if (!x || !x.line) return;
    const f = document.createElement('div'), save = withSecond('adminRecordFromStatement');
    b.closest('.mcact').replaceWith(f);
    const send = { amount: x.line.in, date: x.d, line: x.desc, amounts: [x.line.in, x.line.bal], key: x.keys[0], fee: x.line.fee };
    recordForm(f, { bp: x.bp || undefined, askBp: !x.bp, fixed: { amount: x.line.in, date: x.d }, saveLabel: 'Record it',
      save: (d) => save({ ...send, bp: d.bp || x.bp, items: d.items, allowDup: d.allowDup === true }), done: () => setTimeout(again, 1500) }, recDeps);
  }; });
  // 2.71.0: Tick all in each "In the bank" group; both groups' buttons count the ticks in both (2 to 4 lines can be one payment).
  const paintTicks = () => {
    const list = [...box.querySelectorAll('[data-bgtick]')].filter((c) => c.checked).map((c) => rowOf(c.dataset.bgtick)).filter(Boolean), p = tickedPlan(list);
    box.querySelectorAll('[data-bgticked]').forEach((b) => { b.textContent = p.main.label; b.disabled = p.main.off; b.classList.toggle('hide', !!p.main.hide); b.classList.toggle('alt', !!p.main.alt); });
    box.querySelectorAll('[data-bgwhy]').forEach((w) => { w.textContent = p.main.why || ''; w.classList.toggle('hide', !p.main.why); });
    // 2.72.2: lines for different members: "Record each for its member" is the filled button, above the one that is off.
    box.querySelectorAll('[data-bgeach]').forEach((b) => {
      b.textContent = p.each.label; b.classList.toggle('hide', !p.each.show); b.classList.toggle('alt', !p.each.main);
      const g = b.dataset.bgeach, m = box.querySelector(`[data-bgticked="${g}"]`), w = box.querySelector(`[data-bgwhy="${g}"]`);
      if (m && w) { if (p.each.main) m.before(b); else w.after(b); }
    });
  };
  box.querySelectorAll('[data-bggrp="unrecorded"], [data-bggrp="unknown"]').forEach((d) => wireTicks(d, d.dataset.bggrp, '[data-bgtick]', paintTicks));
  wireFixes(r, rowOf, again); // 2.58.0: the R2 buttons (bankacts.js)
}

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
// 2.90.0 (the owner's plan for the money pages): part 1 of Bank and fixes. One upload (PDF or CSV) keeps the lines and does the line by
// line check of the old Check the bank statement (moneycheck.js), which is closed under the list. The groups are one list, by what the
// admin must do (bankplaces.js); each row says what is wrong first and opens in place, with the same buttons as before.
import { esc } from './format.js';
import { recordForm } from './record.js';
import { todoView } from './todo.js';
import { S, full, $, superAdmin } from './state.js';
import { busy, toast, view, run, roster, loading, waitSlot } from './shell.js';
import { askSure, askText, recDeps } from './todoitems.js';
import { pdfRows, saveOutLines, withSecond, statementOf, renderMoney } from './moneycheck.js';
import { parseStatement } from './reconcile.js';
import { icon } from './ui.js';
import { markSvg } from './beads.js';
import { TICK_GROUPS, tickHtml, tickButton, rowFixButtons, rowNote, tickable, tickedPlan, zeroApartHtml } from './bankfix.js';
import { tickBarHtml, tieLabel, wireTicks } from './ticks.js';
import { wireFixes } from './bankacts.js';
import { parseCsvStatement, isCsvFile } from './bankcsv.js';
import { byAppHtml, wireByApp } from './autoties.js'; // 2.72.0: "N tied by the app"
import { sectionsOf, chipCounts, bankHead, sectionOf, dressBtns, ROW_TITLE, todoWords } from './bankplaces.js';

/** Cents as "R1,344.30", always with the cents (the server sends cents, so nothing is rounded twice; as lib/banklines.js rands). */
export const rc = (c) => { const a = Math.abs(Math.round(Number(c) || 0)); return `R${String(Math.floor(a / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${String(a % 100).padStart(2, '0')}`; };
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "2026-12-01" as "1 Dec 2026" (short, for a phone). */
export const day = (d) => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(String(d || '')); return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}` : String(d || ''); };
/** What the button of a group does (and of each of its rows, when they have no other): [on a row, on the whole group, what it opens]. */
const MAIN = {
  waiting: ['Confirm it in To do', 'Confirm them in To do', 'go:todo:payments'],
  certain: ['', '', 'tienow'],
  outBank: ['Write it down', 'Write them down', 'go:fixmoney:t-moneyOut'],
  outApp: ['Open the ledger', '', 'go:ledger'],
  notSaved: ['Upload the statement', '', 'upload'],
};
/** How far along the admins are, 0 to 100: the groups explained against all groups. */
export function shareExplained(g) {
  if (!g || !g.groups.length) return 100;
  return Math.round((g.groups.filter((x) => !x.fix).length / g.groups.length) * 100);
}
/** The statement's dates in words: "1 Dec 2026 to 20 Dec 2026". */
const span = (g) => `${day(g.from)} to ${day(g.to)}`;

/**
 * The line by line check of the last file chosen (moneycheck.js renderMoney), kept while the admin works on the list, which draws the
 * page again after every fix: { who, box (its element, with its buttons), open }. null: none chosen yet (or by another admin).
 */
let CMP = null;
/** The sections an admin opened, so they are open again when the page is drawn after a fix. Emptied when another statement is chosen. */
const OPEN = new Set();
// The quick wins (26 Dec 2026): it is called "Totals and Excel", and it has no upload button of its own (one upload, at the top).
const lineCheck = `<details class="acc grp" id="mc-fold"><summary><span>Totals and Excel</span></summary><p class="muted accnote">The whole statement against the app: totals, paid twice, odd amounts, and the work list for Excel. "Save this check" is here too.</p>
    <div id="mc-out"><div class="card"><p class="muted">Upload a statement at the top of this page: its totals and the Excel list show here.</p></div></div></details>`;

/**
 * Bank and fixes, This statement. at 'compare': open at the line by line check (old links to Check the bank statement); a section or a
 * group ('match', 'likely'): open there.
 */
export async function bankGapView(id, at = '') {
  if (!full()) return todoView();
  if (CMP && $('mc-fold')) CMP.open = $('mc-fold').open;
  view(`<section>${bankHead('bankgap')}${waitSlot()}<div id="bg-out">${loading('Adding up…')}</div>${lineCheck}
    <input id="bg-f" type="file" accept=".csv,text/csv,text/comma-separated-values,application/pdf,.pdf" class="sr-only" aria-label="Choose the statement: the PDF, or the CSV file from Capitec"></section>`);
  S.cur = 'bankgap';
  $('bg-f').onchange = () => { const f = $('bg-f').files[0]; $('bg-f').value = ''; upload(f); }; // emptied, so the same file can be chosen again
  if (CMP && CMP.who !== S.me.email) CMP = null;
  if (CMP) { $('mc-out').replaceWith(CMP.box); $('mc-fold').open = !!CMP.open; }
  if (at === 'compare') $('mc-fold').open = true;
  let r;
  try { r = await run('adminBankGap', id ? { id } : {}, false); } catch (e) { if (!$('bg-out')) return; $('bg-out').innerHTML = `<p class="msg err">${esc(e.message)}</p><button class="btn alt" type="button" id="bg-again">Try again</button>`; $('bg-again').onclick = () => bankGapView(id, at); return; }
  if (!$('bg-out')) return; // another page was opened while it was adding up
  const sec = sectionOf(at);
  if (sec) OPEN.add(sec);
  paint(r, id);
  const el = sec && document.querySelector(`[data-bxsec="${sec}"]`);
  if (el) el.scrollIntoView({ block: 'start' });
  if (at === 'compare') $('mc-fold').scrollIntoView({ block: 'start' });
}

/** The red box when a statement is not kept (the reason names the line or row; never its words). */
const notKept = (msg) => $('bg-out').insertAdjacentHTML('afterbegin', `<div class="card warnbox" role="alert"><h2 class="hic">${icon('warn')}The statement was not kept</h2><p>${esc(msg)}</p></div>`);
/**
 * Read the statement on this phone (the PDF, or since 2.59.0 the CSV from Capitec) and keep every line (refused when the lines do not
 * add up from the opening to the closing balance). 2.90.0: one upload for both pages it replaces. It is first checked line by line
 * (read only, as Check the bank statement did, so before the app ties anything), then kept. The check is shown even when the lines
 * cannot be kept.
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
  await check(parsed);
  let r;
  try { busy(true, 'Saving the statement…'); r = await run('adminSaveBankLines', { statement: statementOf(parsed) }, false); } catch (e) {
    busy(false);
    notKept(e.message);
    if ($('mc-fold')) $('mc-fold').open = true;
    return;
  } finally { busy(false); }
  // Its money-out lines too, for Money out not in the ledger (a line already saved is left as it is).
  await saveOutLines(parsed).catch(() => null);
  toast(`Statement kept: ${r.lines} lines${r.tied ? `, ${r.tied} tied by the app` : ''}${r.marked ? `, ${r.marked} payments waiting for a check are in the bank` : ''}.`);
  await bankGapView(r.id);
  if (r.warnings && r.warnings.length && $('bg-out')) $('bg-out').insertAdjacentHTML('afterbegin', `<div class="card warnbox" role="alert"><h2 class="hic">${icon('warn')}This statement does not carry on from the last one</h2>${r.warnings.map((w) => `<p>${esc(w)}</p>`).join('')}<p class="muted">Check that no statement is missing, and that the balance was not changed.</p></div>`);
}
/** The line by line check: compared on the server, where the member list is, and drawn in its fold. It never stops the upload. */
async function check(parsed) {
  const box = document.createElement('div'); box.id = 'mc-out';
  if ($('mc-out')) $('mc-out').replaceWith(box);
  CMP = { who: S.me.email, box, open: false };
  try {
    const r = await roster('reconcile', { parsed }, 'Comparing…');
    if (box.isConnected) renderMoney(r.result, parsed, r.figures);
  } catch (e) { box.innerHTML = `<p class="msg err">The totals could not be worked out: ${esc(e.message)}</p>`; CMP.open = true; toast('The totals could not be worked out. See why under Totals and Excel.', 'err'); }
}

/** 2.75.0: a cash deposit row or tie says so (depositmatch.js). */
const CASH_CHIP = '<span class="chip info cdchip">Cash deposit</span>';
/** A number or code that must not break over two lines ("P-0503", "BP-0101"). */
const nw = (t) => `<span class="nw">${esc(t)}</span>`;
/** "21 Nov": the day on a closed row (the year is in the opened part). */
const short = (d) => day(d).replace(/ \d{4}$/, '');
/** The facts of an opened row: [name, HTML] pairs, the empty ones left out. */
const facts = (list) => `<dl class="kv">${list.filter(([, v]) => v).map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>`;
/** The buttons of an opened row, or nothing. */
const actsHtml = (btns, fix) => (btns.length ? `<div class="mcact bxacts">${dressBtns(btns, fix).join('')}</div>` : '');
/** A closed row: what is wrong first, the amount on the right, who, when and the bank's words small and grey; opens in place. */
const lineHtml = (title, sub, chips, amount, body) => `<details class="bxd"><summary><span class="bxt">${title}<small>${sub}</small>${chips ? `<small class="bxchips">${chips}</small>` : ''}</span><b class="amt">${amount < 0 ? '−' : ''}${rc(amount)}</b></summary><div class="bxbody">${body}</div></details>`;
/**
 * One row of a group (2.71.0; 2.90.0: closed, one line of what is wrong): its tick (lines that can be recorded), and opened its facts,
 * then its buttons, one filled. What the group is about (x.todo from the server) is the last line.
 */
function rowHtml(gid, x, i, g = {}) {
  const main = MAIN[gid], btns = [];
  // The quick wins (26 Dec 2026): "Confirm it in To do" opens that payment's card in Payments to check (todo.js openPay), not only the list.
  const pay = gid === 'waiting' ? (x.refs || []).find((n) => /^P-\d+$/.test(n)) : '';
  if (main && main[0]) btns.push(`<button class="link inl" type="button" ${mainAct(main[2])}${pay ? ` data-openpay="${esc(pay)}"` : ''}>${esc(main[0])}</button>`);
  if (['unrecorded', 'unknown'].includes(gid) && x.keys.length === 1 && x.line) btns.push(`<button class="link inl" type="button" data-bgrec="${gid}:${i}">${gid === 'unknown' ? 'Record' : `Record for ${esc(x.bp)}`}</button>`);
  if (gid === 'unknown' && x.keys.length === 1) btns.push(`<button class="link inl" type="button" data-bgnote="${gid}:${i}">Add a note</button>`);
  if ((gid === 'app' || gid === 'differs') && x.keys.length === 1 && ['app', 'admin', 'robot'].includes(x.how)) btns.push(`<button class="link inl" type="button" data-bgback="${esc(x.keys[0])}">Put back</button>`);
  btns.push(...rowFixButtons(gid, x, i, { super: superAdmin() }));
  if (['notSeen', 'undone', 'differs', 'dateFar'].includes(gid) && x.bp) btns.push(`<button class="link inl" type="button" data-bp="${esc(x.bp)}">Open ${esc(x.bp)}</button>`);
  // 2.87.0: Ask Claude to fix this (a saved bank line, full admins): Claude answers in Approvals with a proposal, or why it cannot.
  if (full() && x.keys.length === 1 && /^L[0-9a-f]{16}$/.test(String(x.keys[0])) && !['out', 'app'].includes(gid)) btns.push(`<button class="link inl" type="button" data-askclaude="line" data-ref="${esc(x.keys[0])}">Ask Claude to fix this</button>`);
  const note = rowNote(gid, x, { super: superAdmin() }), tick = tickHtml(gid, x, i), inBank = x.keys.length > 0, refs = (x.refs || []).map(nw).join(', ');
  const body = `<div class="fix">${facts([[inBank ? 'Bank line' : 'In the app', x.d ? `${nw(day(x.d))} · ${rc(x.amount)} ${x.amount < 0 ? 'out' : 'in'}` : ''], ['Reference', esc(x.desc || '')], ['Member', x.bp ? nw(x.bp) : ''], ['Number', refs],
    ['Bank date', x.bankDay && x.bankDay !== x.d ? nw(day(x.bankDay)) : ''], ['Paid date', x.paidOn && x.paidOn !== x.d ? nw(day(x.paidOn)) : ''], ['Why', esc(x.why || '')], ['Note', note ? `${esc(note)}` : '']])}</div>
    ${actsHtml(btns, g.fix || gid === 'parked')}${g.todo ? `<p class="muted bxtodo">${esc(todoWords(g.todo))}</p>` : ''}`;
  return `<div class="bgrow bxr${tick ? ' tk' : ''}" data-bgrow="${gid}:${i}">${tick}${lineHtml(ROW_TITLE[gid] || esc(g.title || ''), [short(x.d), x.bp, ...(x.refs || [])].filter(Boolean).map(nw).concat(x.desc ? [esc(x.desc)] : []).join(' · '), x.cash ? CASH_CHIP : '', x.amount, body)}</div>`;
}
/** What a main button does: opens a page, or a job on this one (wired in wire()). */
const mainAct = (what) => { const [k, go, tab] = what.split(':'); return `data-bxmain="${what}" ${k === 'go' ? `data-go="${go}"${tab ? ` data-tab="${tab}"` : ''}` : `data-bgmain="${what}"`}`; };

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
      ...(check ? { check: true } : { claude: s.why || 'Claude read the statement' }), strong: !other && !check, other, by: '' });
  }
  return { ties, rows };
}
/**
 * The likely ties (2.71.0): a "Tick all" bar and the one button with the count first, then each tie: the payment with the bank amount on
 * the right; opened, the bank line, why, and Forget when the payer memory made it. Who found it, and what to look out for before ticking, are on the closed row.
 */
function likelyHtml(r) {
  const { ties, rows } = likelyTies(r);
  if (!ties.length) return '';
  const line = (k, many) => { const x = rows.get(k); return x ? `${esc(day(x.d))}${many ? ` · ${rc(x.amount)}` : ''}${x.desc ? ` · ${esc(x.desc)}` : ''}` : esc(k); };
  r.likely = ties;
  const why = (t) => [t.why ? esc(t.why) : '', t.claude ? `<b>Suggested by Claude:</b> ${esc(t.claude)}` : '', t.check ? '<b>From the money check:</b> a BP number or a name, within R5 and 10 days. Check it before you tick it.' : ''].filter(Boolean).join('<br>');
  // 2.88.2: a tie already asked (waiting for a second admin) has no tick box: it says who asked, and Tie the ticked ones skips it.
  ties.forEach((t) => { if (t.waiting) t.strong = false; });
  const shown = ties.slice(0, 100), n = shown.filter((t) => t.strong).length, g = r.gap.groups.find((x) => x.id === 'likely') || {};
  const chip = (t, cls = 'info') => `<span class="chip ${cls}">${t}</span>`;
  return `<div class="bgties">${tickBarHtml('likely', shown.filter((t) => !t.waiting).length, n)}<button class="btn sm" type="button" id="bg-tieall"${n ? '' : ' disabled'}>${tieLabel(n)}</button>
    ${shown.map((t, i) => { const first = rows.get(t.keys[0]) || {};
    return `<div class="bgtiebox bxr${t.waiting ? '' : ' tk'}">${t.waiting ? '' : `<label class="bgtick"><input type="checkbox" data-bgtie="${i}"${t.strong ? ' checked' : ''}><span class="sr-only">Tick this tie</span></label>`}
    ${lineHtml(`${ROW_TITLE.likely} ${t.payNos.length > 1 ? `${t.payNos.length} payments` : t.payNos.map(nw).join('')}`, [short(first.d), ...(t.payNos.length > 1 ? t.payNos : []), ...(t.bps || [])].filter(Boolean).map(nw).concat(first.desc ? [esc(first.desc)] : []).join(' · '),
      `${t.cash ? CASH_CHIP : ''}${t.claude ? chip('Suggested by Claude') : ''}${t.check ? chip('From the money check') : ''}${t.other || t.check ? `<span class="bxwhy">${[t.other ? esc(t.why) : '', t.check ? 'Check it before you tick it' : ''].filter(Boolean).join('. ')}</span>` : ''}${t.waiting ? `<span class="apchip wait">${esc(t.waiting)}</span>` : ''}`, t.bank,
      `<div class="fix">${facts([['Bank line', t.keys.map((k) => line(k, t.keys.length > 1)).join('<br>')], ['Payment', t.payNos.map(nw).join(', ')], ['Member', (t.bps || []).map(nw).join(', ')], ['Why', why(t)]])}</div>
      ${t.mem ? actsHtml([`<button class="link inl" type="button" data-bgforget="${i}" aria-label="Forget that this payer pays for ${esc(t.mem.bp)}">Wrong payer? Forget it</button>`], false) : ''}`)}</div>`; }).join('')}
    <p class="muted">${esc(todoWords(g.todo))} A tie is a note that the bank line is this payment's money: no money moves.</p></div>`;
}

/** How many rows of a group are drawn at first; the rest with Show all. */
const SHOWN = 20;
const tiesOf = (r, id) => r.gap.ties.filter((t) => t.tier === id).length;
/** How many things a group is: 'certain' and 'likely' count ties (a tie is a bank line and a payment: two rows), the others rows. */
const countOf = (r) => (x) => (x.id === 'likely' ? likelyTies(r).ties.length : x.id === 'certain' ? tiesOf(r, 'certain') || x.count : x.count);
const net = (c) => `${c < 0 ? '−' : ''}${rc(c)}`;
/**
 * The quick wins (26 Dec 2026): what a section or group does to the gap, in words, not a signed amount: "in the bank only" (the bank has
 * more), "in the app only" (the app has more); for money out, "out in the bank only" or "out in the app only". Nothing when it is R0.00.
 */
export const gapWords = (c, dir = '') => {
  if (!Math.round(Number(c) || 0)) return '';
  const bank = c > 0;
  return dir === 'out' ? (bank ? 'out in the app only' : 'out in the bank only') : bank ? 'in the bank only' : 'in the app only';
};
/** The amount on the right of a closed section: unsigned, and none for R0.00 (its words are on the grey line). */
const amtHtml = (c) => (Math.round(Number(c) || 0) ? `<b class="amt">${rc(c)}</b>` : '');

/** The rows of a group, with its buttons for many lines at once above them. */
function rowsHtml(r, x, how) {
  if (x.id === 'likely') return likelyHtml(r);
  const main = MAIN[x.id], rows = x.id === 'certain' ? x.rows.filter((row) => row.keys.length) : x.rows, shown = rows.slice(0, SHOWN), n = x.id === 'certain' ? tiesOf(r, 'certain') : 0;
  const label = n ? `Tie ${n} now` : main && shown.length > 1 ? main[1] : '';
  // 2.71.0: the group's one button; filled for the sure matches (they have no other), outlined where each row has its own.
  const btn = label ? `<button class="btn${n ? '' : ' alt'} sm" type="button" ${mainAct(main[2])}>${esc(label)}</button>` : '';
  // "How ticking works" is said once in a section, under its rows.
  const [bar, words] = tickButton(x.id, shown.filter((row) => tickable(x.id, row)).length).split('<details class="mhow">');
  return `${btn}${bar}
    ${shown.map((row, i) => rowHtml(x.id, row, i, x)).join('')}
    ${x.id !== 'certain' && x.rows.length > shown.length ? `<button class="btn alt sm" type="button" data-bgall="${x.id}">Show all ${x.rows.length + (x.more || 0)}</button>` : ''}${how && words ? `<details class="mhow">${words}` : ''}`;
}
/** A group in its section: its rows. Parked lines (nothing to do now) are one closed line of their own beside other groups. */
function groupHtml(r, x, how, alone) {
  const n = countOf(r)(x), html = rowsHtml(r, x, how);
  if (x.id !== 'parked' || alone) return `<div class="bggrp" data-bggrp="${x.id}">${html}</div>`;
  return `<details class="bggrp bxmany" data-bggrp="${x.id}"><summary><span class="bxt">${esc(ROW_TITLE[x.id] || x.title)}<small>${[`${n} ${n === 1 ? 'line' : 'lines'}`, gapWords(x.net)].filter(Boolean).join(' · ')}</small></span>${amtHtml(x.net)}</summary>${html}</details>`;
}
/** A section, closed: what to do, how many and the amount; one tap opens its rows. */
function sectionHtml(r, x) {
  const kept = x.groups.filter((y) => !y.fix).reduce((t, y) => t + y.count, 0), last = x.groups.filter((z) => TICK_GROUPS.includes(z.id)).pop();
  return `<details class="card bxlist bxsec" data-bxsec="${x.id}" data-dir="${x.dir}"><summary><span class="bxt">${esc(x.title)}<small>${[x.n ? `${x.n} to look at` : '', kept ? `${kept} parked` : '', gapWords(x.net, x.dir)].filter(Boolean).join(' · ')}</small></span>${amtHtml(x.net)}</summary>
    ${x.groups.map((y) => groupHtml(r, y, y === last, x.groups.length === 1)).join('')}</details>`;
}
/** The whole list of one statement (pure): the sections by what to do, Explained, and the sum that shows they are the whole gap. */
export function listHtml(r) {
  const g = r.gap, s = sectionsOf(g, countOf(r)), n = chipCounts(s.sections), pct = shareExplained(g);
  const chip = (dir, label, k) => `<button type="button" class="chip2${dir ? '' : ' on'}" data-bxdir="${dir}" aria-pressed="${dir ? 'false' : 'true'}">${label}<b>${k}</b></button>`;
  return `${n.all ? `<div class="chips bxchipsbar">${chip('', 'All', n.all)}${chip('in', 'Money in', n.in)}${chip('out', 'Money out', n.out)}</div>` : '<p class="msg ok">Nothing to fix. Nice work.</p>'}
    ${s.sections.map((x) => sectionHtml(r, x)).join('')}
    ${s.explained.groups.length ? `<details class="acc grp" id="bg-exp"><summary><span>Explained <span class="accn">· ${s.explained.n}${Math.round(s.explained.net) ? ` · ${net(s.explained.net)}` : ''}</span></span></summary>
      ${s.explained.groups.map((x) => `<h3 class="bxh">${esc(x.title)} <small>${x.count}${Math.round(x.net) ? ` · ${net(x.net)}` : ''}</small></h3><div class="card bxlist"><div class="bggrp" data-bggrp="${x.id}">${rowsHtml(r, x)}</div></div>`).join('')}</details>` : ''}
    <div class="card bxsum" id="bg-sum"><h2>What makes up the gap</h2>${facts([['To fix', net(s.fixNet)], ['Explained', net(s.explained.net)], ['Together', `<b>${net(s.all)}</b>`], ['Bank', rc(g.bank)], ['App', rc(g.app)], ['Apart', `<b>${net(g.apart)}</b>`]])}
      ${s.ok ? '' : '<p class="msg err">The list does not add up to the gap. Tell a developer.</p>'}
      <div class="bgbar" role="img" aria-label="${esc(g.head.left)}"><span style="width:${pct}%"></span></div><p class="muted">${esc(g.head.left)}</p>${byAppHtml(g)}</div>`;
}

function paint(r, id) {
  const g = r.gap, box = $('bg-out');
  if (!g) {
    box.innerHTML = `<div class="card"><p class="bgbig">No bank statement saved yet.</p><p class="muted">Download the statement from Capitec (the PDF, or the CSV file) and choose it here. It is read on this phone; every line is kept, for admins only.</p><label for="bg-f" class="btn">Choose the statement</label></div>`;
    return;
  }
  const head = g.head, fixes = g.groups.filter((x) => x.fix).length;
  const look = chipCounts(sectionsOf(g, countOf(r)).sections).all; // the same count as the All button and the sections
  box.innerHTML = `<div class="card bghead${head.ok && (g.apart || !fixes) ? ' ok' : ''}">
      ${r.statements.length > 1 ? `<label for="bg-st" class="sr-only">Statement</label><select id="bg-st">${r.statements.map((s) => `<option value="${esc(s.id)}"${s.id === g.id ? ' selected' : ''}>${esc(`${day(s.from)} to ${day(s.to)}`)}${s.lines ? '' : ' (lines not saved)'}</option>`).join('')}</select>` : `<p class="muted">Statement ${esc(span(g))}</p>`}
      ${g.apart ? `<p class="bgbig">${rc(g.apart)} ${head.ok ? 'apart, all explained' : 'to explain'}</p>` : zeroApartHtml(g, fixes, rc, fixes ? '' : markSvg())}
      <p class="muted bxba"><span class="nw">Bank ${rc(g.bank)}</span> · <span class="nw">App ${rc(g.app)}</span> · <span class="nw">${g.apart ? `${rc(g.apart)} apart` : 'the same'}</span></p>
      ${look ? `<p class="bxn"><b>${look} to look at</b> in this statement</p>` : ''}<label for="bg-f" class="btn sm">Upload a newer statement</label><p class="muted bxsmall">The PDF or the CSV file from Capitec. It is read on this phone.</p></div>
    ${listHtml(r)}
    <details class="card fold"><summary><h2>How this works</h2></summary><p>Bank is the statement's closing balance. App is its opening balance plus what the app recorded in its dates.</p><p>The bank and the app should go up by the same amount over a statement. When they do not, the difference is split into groups. The list is in the order of what you must do; tap a line to see its facts and its buttons.</p><p>"Explained" lines are fine as they are (a date in another statement, a bank fee, a note an admin saved). To fix and Explained together are always the whole gap.</p><p>A tie says which payment a bank line is. It never moves money and never confirms a payment. The app ties a line itself only when it is certain: the amount, the BP number (or a payer you linked) and the dates agree and nothing else fits; or the same member paid the same amount more than once and the lines and payments pair up in date order; or a cash batch's code and exact total are on the line. Put back takes a tie off; the app then leaves that line to you. A super admin can switch this off.</p><p>Tick all ticks every line in a list; the button says how many are ticked. Each ticked line still goes through the same steps and the same approvals as one on its own.</p><p>The app also suggests ties from a member's cellphone number in the reference, from what was read on the slip, and from payers it has seen before in ties you approved. These are only "likely": two admins decide. If it learned a payer wrongly, tap "Wrong payer? Forget it".</p><p>Cash deposits (marked "Cash deposit") are looked for on the slip's date, one day either side, at exactly the slip's amount. The app ties one itself only when the BP number or the reference typed on the slip is in the line and nothing else fits. The depositor's name, or the times on several slips of the same amount and day (the bank lists a day's lines in order), only suggest a tie: two admins decide.</p><p>Claude can only suggest ties ("Suggested by Claude"). It never ties, approves or confirms anything.</p><p>The statement can be the PDF or the CSV file from the Capitec app. Either way it is kept only when every line adds up to the cent.</p></details>`;
  wire(r, id);
}

function wire(r, id) {
  const box = $('bg-out'), g = r.gap, again = () => bankGapView(g.id || id);
  const grp = (gid) => g.groups.find((x) => x.id === gid);
  box.querySelectorAll('[data-bxsec]').forEach((d) => {
    d.open = OPEN.has(d.dataset.bxsec);
    d.addEventListener('toggle', () => (d.open ? OPEN.add(d.dataset.bxsec) : OPEN.delete(d.dataset.bxsec)));
  });
  // Money in or money out: only those sections, opened. Nothing is closed for the admin, so ticked rows stay in view. The sum under the
  // list is always of all of them.
  box.querySelectorAll('[data-bxdir]').forEach((b) => { b.onclick = () => {
    box.querySelectorAll('[data-bxdir]').forEach((c) => { const on = c === b; c.classList.toggle('on', on); c.setAttribute('aria-pressed', String(on)); });
    box.querySelectorAll('[data-bxsec]').forEach((e) => { e.hidden = !!b.dataset.bxdir && !!e.dataset.dir && e.dataset.dir !== b.dataset.bxdir; if (b.dataset.bxdir && !e.hidden) e.open = true; });
  }; });
  oneOpen(box);
  if ($('bg-st')) $('bg-st').onchange = () => { OPEN.clear(); bankGapView($('bg-st').value); };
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
    b.closest('[data-bggrp]').querySelectorAll('.bgrow').forEach((e) => e.remove());
    b.insertAdjacentHTML('beforebegin', x.rows.map((row, i) => rowHtml(x.id, row, i, x)).join(''));
    b.remove(); wireRows(r, again); oneOpen(box);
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
      const a = await run('adminTieAsk', { ties: ticked.map((t) => ({ keys: t.keys, payNos: t.payNos })), reason: `Bank and fixes, statement ${span(g)}` }, 'Sending…');
      toast(`Sent: ${a.asked} ${a.asked === 1 ? 'tie' : 'ties'} wait for a different full admin (Approvals).${a.refused && a.refused.length ? ` ${a.refused.length} not sent: ${a.refused[0].why}.` : ''}`);
      $('bg-tieall').disabled = true; $('bg-tieall').dataset.sent = '1';
    } catch (e) { toast(e.message, 'err'); }
  };
  wireRows(r, again);
  wireByApp(again, r.gap); // 2.72.0
}
/** One row open at a time, so the list stays where it is; a row with a form in it stays open. */
function oneOpen(box) {
  box.querySelectorAll('.bxd').forEach((d) => { d.ontoggle = () => { if (d.open) box.querySelectorAll('.bxd[open]').forEach((o) => { if (o !== d && !o.querySelector('input')) o.open = false; }); }; });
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
    const f = document.createElement('div'), save = withSecond('adminRecordFromStatement'), row = b.closest('details');
    if (row) row.open = true; // also tapped for the admin by "Record 1 ticked line"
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

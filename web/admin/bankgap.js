// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.56.0, Bank vs app (Money): the bank and the app over one saved statement, on one line ("Bank R36,238.82 · App R34,894.52 ·
// R1,344.30 to explain"), and what makes up the gap in groups, each with one button. The numbers come from the server (lib/bankgap.js,
// the same function as the nightly money check), so the groups always add up to the gap, to the cent. A tie is a note that a bank line
// holds a payment's money: it never moves money. The app ties the certain ones itself; likely ones are ticked and sent at once, and a
// different full admin approves them in one tap; Put back takes a tie off. Full admins only.
// 2.103.0: the head says both sides (the bank has more, the app has more), not only what is left when one is taken off the other.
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
// 2.92.4 (one statement, one list; the owner's order of 26 Dec 2026, release 4): this list is the one list of a statement. The 18 groups (22 since 2.126.2)
// are 6 action groups (Confirm, Say who paid, Match, Put right, Money out, then Explained, folded); every row keeps its buttons. What only
// the line by line check had is here now: "Paid twice?" and "Odd amount" on Say who paid rows (the server's stmthints.js), lines that make
// one payment marked in Match, "Add a note" on any line or payment it had "Dealt with…" on, and the totals and the Excel work list in
// Totals and Excel (stmttotals.js), for any saved statement. "Save this check" is gone (the owner's decision): bank proof for a confirmed
// payment comes only from a tie two admins make (or the app makes itself).
// 2.101.0: a joining fees group (joinfees.js) is one row: what its deposits do not cover, and the BP numbers to ask. Its button opens the group.
// 2.106.0 (WO-12a): the page opens with both sides and "Do next", one list of everything to fix, the largest effect first (banknext.js); on
// a laptop the opened row is beside the list. "By kind" is the same rows under their headings, with the tick boxes, as before. The sum and
// what is explained stay folded below. No rule and no button changed what it does.
// 2.107.0: under the two sides, closing the month (closemonth.js); a line a closed month holds has no buttons and no tick box.
import { esc } from './format.js';
import { recordForm } from './record.js';
import { todoView } from './todo.js';
import { S, full, $, superAdmin, aloneNow } from './state.js';
import { busy, toast, view, run, roster, loading, waitSlot, readFailed } from './shell.js';
import { askSure, askText, recDeps } from './todoitems.js';
import { pdfRows, saveOutLines, withSecond, statementOf } from './moneycheck.js';
import { totalsHtml, gapWorklist, fileWorklist, WORK_HEAD, notKeptHtml } from './stmttotals.js';
import { downloadCsv } from './members.js';
import { parseStatement } from './reconcile.js';
import { icon } from './ui.js';
import { markSvg } from './beads.js';
import { TICK_GROUPS, tickHtml, tickButton, rowFixButtons, rowNote, tickable, tickedPlan, zeroApartHtml } from './bankfix.js';
import { tickBarHtml, tieLabel, wireTicks } from './ticks.js';
import { wireFixes } from './bankacts.js';
import { payLinesAsk } from './paylines.js'; // 2.109.0
import { parseCsvStatement, isCsvFile } from './bankcsv.js';
import { byAppHtml, wireByApp } from './autoties.js'; // 2.72.0: "N tied by the app"
import { sectionsOf, chipCounts, bankHead, sectionOf, dressBtns, ROW_TITLE, todoWords, HINTS, noteKey } from './bankplaces.js';
import { balanced, nextList, nextRowHtml, nextCard, effectAsk, effectFoot, effectHtml, headHtml, spanWords } from './banknext.js'; // 2.106.0
import { beside, freshPane, onPanes, panes } from './beside.js';
import { noteSides } from './nightcheck.js';
import { closedWords, closeHtml, shutHtml, wireClose } from './closemonth.js'; // 2.107.0: close a month
import { didInto } from './claudedid.js'; // 2.106.0: What Claude did, with Put back
import { oldDepsInto } from './olddeps.js'; // 2.92.8: the old deposits typed by hand, under Say who paid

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
 * 2.92.4: Totals and Excel (stmttotals.js), kept while the admin works on the list, which draws the page again after every fix:
 * { who, id (the saved statement its totals are of), file (a file that could not be kept: { res, fig }), html, open }. null: not
 * worked out yet. Never kept for another admin.
 */
let TOT = null;
/** The sections an admin opened, so they are open again when the page is drawn after a fix. Emptied when another statement is chosen. */
const OPEN = new Set();
/** 2.106.0: how the list is shown: 'next' (Do next, the largest effect first) or 'kind' (under its headings, with tick boxes). */
let VIEW = 'next';
/** The row of Do next that is open (its key), so it is open again when the page is drawn after a fix or on Back; and is all of it shown? */
let AT = '', ALL = false;
// The quick wins (26 Dec 2026): it is called "Totals and Excel", and it has no upload button of its own (one upload, at the top).
// 2.92.4 (one statement, one list): it is only the totals and the work list now; every line is in the list above, with its buttons.
const totalsFold = `<details class="acc grp" id="mc-fold"><summary><span>Totals and Excel</span></summary><p class="muted accnote">Joining fees and contributions, bank against the app, and every line of this statement for Excel.</p>
    <div id="mc-out"></div></details>`;

let ASKED = 0; // 2.107.0: two statements chosen quickly: only the answer for the last one is shown, whichever comes first
/**
 * Bank and fixes, This statement. at: a section or a group ('match', 'likely'), or an old name of either ('find', 'twice'), opens
 * there; 'explained' (or one of its groups) opens Explained; 'totals' (and the old line by line check's names) opens Totals and Excel.
 */
export async function bankGapView(id, at = '') {
  if (!full()) return todoView();
  const mine = ASKED += 1;
  if (TOT && $('mc-fold')) TOT.open = $('mc-fold').open;
  view(`<section class="bgpage">${bankHead('bankgap')}${waitSlot()}<div id="bg-out">${loading('Adding up…')}</div>${totalsFold}
    <input id="bg-f" type="file" accept=".csv,text/csv,text/comma-separated-values,application/pdf,.pdf" class="sr-only" aria-label="Choose the statement: the PDF, or the CSV file from Capitec"></section>`);
  S.cur = 'bankgap';
  $('bg-f').onchange = () => { const f = $('bg-f').files[0]; $('bg-f').value = ''; upload(f); }; // emptied, so the same file can be chosen again
  if (TOT && TOT.who !== S.me.email) TOT = null;
  const sec = sectionOf(at);
  let r;
  try { r = await run('adminBankGap', id ? { id } : {}, false); } catch (e) { if (!$('bg-out') || mine !== ASKED) return; readFailed($('bg-out'), e, () => bankGapView(id, at)); return; }
  if (!$('bg-out') || mine !== ASKED) return; // another page, or another statement, was opened while it was adding up
  const g = r.gap;
  if (g && g.sides && r.statements[0] && r.statements[0].id === g.id) noteSides({ id: g.id, from: g.from, to: g.to, bankMore: g.sides.bankMore, appMore: g.sides.appMore, apart: g.apart }); // Money's row and Checks say these
  // 2.106.0: opened anew (not Back, nor after a fix here), it starts at the top of Do next; a link to one kind opens that kind.
  if (S.bgAt !== S.navN) { S.bgAt = S.navN; if (!S.was) { VIEW = 'next'; AT = ''; ALL = false; freshPane('bankgap'); } }
  if (sec && sec !== 'totals' && sec !== 'explained') { OPEN.add(sec); VIEW = 'kind'; }
  paint(r, id);
  totals(r, sec === 'totals');
  const el = sec === 'totals' ? $('mc-fold') : sec === 'explained' ? $('bg-exp') : sec && document.querySelector(`[data-bxsec="${sec}"]`);
  if (el) { if (sec === 'explained') el.open = true; el.scrollIntoView({ block: 'start' }); }
  didInto($('bg-didbox'), at === 'did'); // 2.106.0: What Claude did, read after the page is drawn too
  // 2.92.8: read after the page is drawn (at 'olddeps': the old Bank deposits link, opened there). Not there when none is open.
  await oldDepsInto($('bg-out'), at === 'olddeps', () => bankGapView((r.gap && r.gap.id) || id));
}

/** The red box when a statement is not kept: why, and what to do (stmttotals.js notKeptHtml; the reason names the line or row, never its words). */
const notKept = (msg) => { if ($('bg-out')) $('bg-out').insertAdjacentHTML('afterbegin', notKeptHtml(msg, icon('warn'))); };
/**
 * Read the statement on this phone (the PDF, or since 2.59.0 the CSV from Capitec) and keep every line (refused when the lines do not
 * add up from the opening to the closing balance). 2.92.4: it is kept first; the list and its totals are of the kept statement. When it
 * cannot be kept, the file is still compared on the server (read only) so its totals and work list are under Totals and Excel.
 */
async function upload(file) {
  if (!file) return;
  let parsed;
  if (isCsvFile(file)) {
    try { parsed = parseCsvStatement(await file.text()); } catch (e) { return toast(e); }
    if (parsed.error) return notKept(parsed.error);
  } else {
    try { parsed = parseStatement(await pdfRows(file)); } catch (e) { return toast(e); }
    if (!parsed.lines.length) return toast('No transactions were found in that PDF.', 'problem');
  }
  let r;
  try { busy(true, 'Saving the statement…'); r = await run('adminSaveBankLines', { statement: statementOf(parsed) }, false); } catch (e) {
    busy(false);
    notKept(e.message);
    await fileTotals(parsed);
    return;
  } finally { busy(false); }
  // Its money-out lines too, for Money out (a line already saved is left as it is).
  await saveOutLines(parsed).catch(() => null);
  toast(`Statement kept: ${r.lines} lines\n${[r.tied ? `${r.tied} tied by the app.` : '', r.marked ? `${r.marked} payments waiting for a check are in the bank.` : ''].filter(Boolean).join(' ')}`, 'done');
  const open = !!($('mc-fold') && $('mc-fold').open); // Totals and Excel stays open (for the new statement) when it was open
  TOT = null;
  await bankGapView(r.id);
  if (open && $('mc-fold')) $('mc-fold').open = true;
  if (r.warnings && r.warnings.length && $('bg-out')) $('bg-out').insertAdjacentHTML('afterbegin', `<div class="card warnbox" role="alert"><h2 class="hic">${icon('warn')}This statement does not carry on from the last one</h2>${r.warnings.map((w) => `<p>${esc(w)}</p>`).join('')}<p class="muted">Check that no statement is missing, and that the balance was not changed.</p></div>`);
}
/** A file that could not be kept: compared on the server (where the member list is; nothing saved) for its totals and work list. */
async function fileTotals(parsed) {
  try {
    const x = await roster('reconcile', { parsed }, 'Adding up…');
    TOT = { who: S.me.email, file: { res: x.result, fig: x.figures }, open: true };
  } catch (e) { TOT = { who: S.me.email, file: null, html: `<p class="msg err">The totals of this file could not be worked out: ${esc(e.message)}</p>`, open: true }; }
  drawTotals();
  if ($('mc-fold')) $('mc-fold').open = true;
}
/** Draws Totals and Excel from TOT, and wires its Excel button. g: the gap shown (its lines are the work list of a kept statement). */
function drawTotals(g = null) {
  const box = $('mc-out'); if (!box || !TOT) return;
  const f = TOT.file;
  const csv = () => `<div class="card"><button class="btn alt" type="button" id="mc-csv">Download the work list (Excel)</button><p class="muted">${f ? "This file's lines, by what to do. Nothing was saved." : 'Every line of this statement, by what to do.'}</p></div>`;
  box.innerHTML = f ? `<p class="msg err">From the file that was not kept, not from a saved statement.</p>${csv()}${totalsHtml(f.res, f.fig)}` : `${g ? csv() : ''}${TOT.html || ''}`;
  if ($('mc-csv')) $('mc-csv').onclick = () => downloadCsv(f ? 'Bank statement not kept' : `Bank statement ${g.from} to ${g.to}`, WORK_HEAD, f ? fileWorklist(f.res) : gapWorklist(g, todoWords));
}
/**
 * The fold for the statement shown (r): its Excel button at once, and its totals once the fold is opened (one heavier read, so only
 * then; kept while the admin works). open: open it now (an old link to the line by line check).
 */
function totals(r, open) {
  const g = r.gap, fold = $('mc-fold'); if (!fold) return;
  if (TOT && TOT.file) { drawTotals(); fold.open = TOT.open !== false; return; }
  if (!g) { $('mc-out').innerHTML = '<div class="card"><p class="muted">Upload a statement at the top of this page: its totals and the Excel list show here.</p></div>'; return; }
  if (!TOT || TOT.id !== g.id) TOT = { who: S.me.email, id: g.id, html: '', open: false };
  drawTotals(g);
  const t = TOT; // this statement's (another statement chosen meanwhile has its own)
  const load = async () => {
    if (t.html || t.loading) return;
    t.loading = true;
    $('mc-out').insertAdjacentHTML('beforeend', `<div id="mc-wait">${loading('Adding up…')}</div>`);
    try { const x = await roster('reconcile', { id: g.id }, false); t.html = totalsHtml(x.result, x.figures); } catch (e) { t.html = `<p class="msg err">The totals could not be worked out: ${esc(e.message)}</p>`; }
    t.loading = false;
    if ($('mc-out') && TOT === t) drawTotals(g);
  };
  fold.addEventListener('toggle', () => { t.open = fold.open; if (fold.open) load(); });
  fold.open = open || !!TOT.open;
  if (fold.open) load();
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
 * then its buttons, one filled. What to do (g.todo from the server, or the row's own x.todo) is the last line.
 */
function rowBtns(gid, x, i) {
  if (x.shut) return []; // 2.107.0: shutHtml says why
  if (gid === 'short') return []; // 2.126.2: accepted as paid in full, so no Put back, Ask Claude or any other fix
  const main = MAIN[gid], btns = [];
  // The quick wins (26 Dec 2026): "Confirm it in To do" opens that payment's card in Payments to check (todo.js openPay), not only the list.
  const pay = gid === 'waiting' ? (x.refs || []).find((n) => /^P-\d+$/.test(n)) : '';
  if (main && main[0]) btns.push(`<button class="link inl" type="button" ${mainAct(main[2])}${pay ? ` data-openpay="${esc(pay)}"` : ''}>${esc(main[0])}</button>`);
  if (['unrecorded', 'unknown'].includes(gid) && x.keys.length === 1 && x.line) btns.push(`<button class="link inl" type="button" data-bgrec="${gid}:${i}">${gid === 'unknown' ? 'Record' : `Record for ${esc(x.bp)}`}</button>`);
  // 2.106.0: the line names one member, but the money is another's: the same form and the same call, with the BP number typed.
  if (gid === 'unrecorded' && x.keys.length === 1 && x.line) btns.push(`<button class="link inl" type="button" data-bgrec="${gid}:${i}" data-other="1">It is someone else</button>`);
  // 2.92.4: "Add a note" on every line or payment the line by line check had "Dealt with…" on (a note only: the line moves to Explained).
  if (noteKey(gid, x)) btns.push(`<button class="link inl" type="button" data-bgnote="${gid}:${i}">Leave it, with a note</button>`);
  if (gid === 'noted' && x.noted && x.noted.key) btns.push(`<button class="link inl" type="button" data-bgunnote="${esc(x.noted.key)}">Take the note off</button>`);
  // 2.105.0: also on a line whose payment was undone as another member's money (x.other).
  if ((gid === 'app' || gid === 'differs' || (gid === 'undone' && x.other)) && x.keys.length === 1 && ['app', 'admin', 'robot'].includes(x.how) && !x.linesOf) btns.push(`<button class="link inl" type="button" data-bgback="${esc(x.keys[0])}">Put back</button>`);
  // 2.109.0: a payment on two bank lines: each line with its own Put back (paylines.js). It had none here, and the server asked for one at a time.
  if (gid !== 'joinDone') for (const no of x.linesOf || []) btns.push(`<button class="link inl" type="button" data-bglines="${esc(no)}" aria-label="Put one bank line of ${esc(no)} back">Put one line back</button>`);
  btns.push(...rowFixButtons(gid, x, i, { super: superAdmin() }));
  if (['notSeen', 'undone', 'differs', 'dateFar'].includes(gid) && x.bp) btns.push(`<button class="link inl" type="button" data-bp="${esc(x.bp)}">Open ${esc(x.bp)}</button>`);
  if (x.join) btns.push('<button class="link inl" type="button" data-bxmain="join" data-go="joinfees">Open the group</button>'); // 2.101.0
  // 2.87.0: Ask Claude to fix this (a saved bank line, full admins): Claude answers in Approvals with a proposal, or why it cannot.
  if (full() && !x.join && x.keys.length === 1 && /^L[0-9a-f]{16}$/.test(String(x.keys[0])) && !['out', 'app'].includes(gid)) btns.push(`<button class="link inl" type="button" data-askclaude="line" data-ref="${esc(x.keys[0])}">Ask Claude to fix this</button>`);
  return btns;
}
/** The facts of a row, for its opened part (hint: also what its hint means; on Do next that is said by itself). */
function rowFacts(gid, x, hint = true) {
  const note = rowNote(gid, x, { super: superAdmin() }) || (x.noted && x.noted.text) || '', inBank = x.keys.length > 0, refs = (x.refs || []).map(nw).join(', '), h = hint && HINTS[x.hint];
  return facts(x.join ? [['Group', `${nw(x.join.no)} · ${esc(x.join.name)}`], ['Sum', esc(x.why || '')], ['Members', x.join.bps.map(nw).join(', ')], ['Numbers', refs]] : [[inBank ? 'Bank line' : 'In the app', x.d ? `${nw(day(x.d))} · ${rc(x.amount)} ${x.amount < 0 ? 'out' : 'in'}` : ''], ['Reference', esc(x.desc || '')], ['Member', x.bp ? nw(x.bp) : ''], ['Number', refs],
    ['Bank date', x.bankDay && x.bankDay !== x.d ? nw(day(x.bankDay)) : ''], ['Paid date', x.paidOn && x.paidOn !== x.d ? nw(day(x.paidOn)) : ''], ['Why', esc(x.why || '')], ['Hint', h ? esc(h[1]) : ''], ['Note', note ? `${esc(note)}` : '']]);
}
function rowHtml(gid, x, i, g = {}) {
  const hint = HINTS[x.hint], tick = x.shut ? '' : tickHtml(gid, x, i);
  const body = `<div class="fix">${rowFacts(gid, x)}</div>
    ${shutHtml(x)}${actsHtml(rowBtns(gid, x, i), g.fix || gid === 'parked')}${!x.shut && (x.todo || g.todo) ? `<p class="muted bxtodo">${esc(todoWords(x.todo || g.todo))}</p>` : ''}`; // 2.99.2: x.todo, a row that is not like the rest of its group (an undone copy)
  return `<div class="bgrow bxr${tick ? ' tk' : ''}" data-bgrow="${gid}:${i}">${tick}${lineHtml(ROW_TITLE[gid] || esc(g.title || ''), (x.join ? [x.join.name] : [short(x.d), x.bp, ...(x.refs || [])]).filter(Boolean).map(x.join ? esc : nw).concat(x.desc ? [esc(x.desc)] : []).join(' · '), `${x.cash ? CASH_CHIP : ''}${hint ? `<span class="chip warn">${esc(hint[0])}</span>` : ''}`, x.amount, body)}</div>`;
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
  const ties = g.ties.filter((t) => t.tier === 'likely').map((t) => ({ ...t, by: '' })), shutOf = (keys) => (keys.map((k) => rows.get(k)).find((x) => x.shut) || {}).shut; // 2.107.0
  ties.forEach((t) => t.keys.forEach((k) => have.set(k, t)));
  for (const s of r.suggest || []) {
    const keys = s.keys || [s.key];
    if (!keys.every((k) => rows.has(k))) continue;
    const same = have.get(keys[0]);
    // 2.72.0: a match the money check sent ("From the money check") is shown the same way, but ticked only when the app found it too.
    // 2.102.0: from 'admin', an admin said so when recording the line (adminLineIsPayment).
    const check = s.from === 'check', said = s.from === 'admin';
    if (said && same && same.keys.join('+') === keys.slice().sort().join('+') && same.payNos.join('+') === s.payNos.slice().sort().join('+')) { same.said = s.by; same.strong = true; continue; }
    if (same && same.keys.join('+') === keys.slice().sort().join('+') && same.payNos.join('+') === s.payNos.slice().sort().join('+')) { if (check) same.check = true; else { same.claude = s.why || 'Claude read the statement'; same.strong = true; } continue; }
    // The app found another payment for this line: both are shown, Claude's unticked, so an admin chooses one.
    const other = keys.some((k) => have.has(k));
    ties.push({ keys, payNos: s.payNos, bank: keys.reduce((t, k) => t + Math.abs(rows.get(k).amount), 0), app: 0, why: other ? 'The app found another payment for this line: tick only one' : '',
      ...(check ? { check: true } : said ? { said: s.by } : { claude: s.why || 'Claude read the statement' }), strong: !other && !check, other, by: '', ...(shutOf(keys) ? { shut: shutOf(keys) } : {}) });
  }
  return { ties, rows };
}
/** Who else says this match is right: Claude, an admin or the money check. */
const tieSaid = (t) => [t.claude ? `<b>Suggested by Claude:</b> ${esc(t.claude)}` : '', t.said ? `<b>${esc(t.said)} said so</b> instead of recording the line again.` : '', t.check ? '<b>From the money check:</b> a BP number or a name, within R5 and 10 days. Check it before you tick it.' : ''].filter(Boolean).join('<br>');
/**
 * The likely ties (2.71.0): a "Tick all" bar and the one button with the count first, then each tie: the payment with the bank amount on
 * the right; opened, the bank line, why, and Forget when the payer memory made it. Who found it, and what to look out for before ticking, are on the closed row.
 */
function likelyHtml(r) {
  const { ties, rows } = likelyTies(r);
  if (!ties.length) return '';
  const line = (k, many) => { const x = rows.get(k); return x ? `${esc(day(x.d))}${many ? ` · ${rc(x.amount)}` : ''}${x.desc ? ` · ${esc(x.desc)}` : ''}` : esc(k); };
  r.likely = ties;
  const why = (t) => [t.why ? esc(t.why) : '', tieSaid(t)].filter(Boolean).join('<br>');
  // 2.88.2: a tie already asked (waiting for a second admin) has no tick box: it says who asked, and Tie the ticked ones skips it.
  ties.forEach((t) => { if (t.waiting || t.shut) t.strong = false; });
  const shown = ties.slice(0, 100), n = shown.filter((t) => t.strong).length, g = r.gap.groups.find((x) => x.id === 'likely') || {};
  const chip = (t, cls = 'info') => `<span class="chip ${cls}">${t}</span>`;
  return `<div class="bgties">${tickBarHtml('likely', shown.filter((t) => !t.waiting && !t.shut).length, n)}<button class="btn sm" type="button" id="bg-tieall"${n ? '' : ' disabled'}>${tieLabel(n)}</button>
    ${shown.map((t, i) => { const first = rows.get(t.keys[0]) || {};
    return `<div class="bgtiebox bxr${t.waiting || t.shut ? '' : ' tk'}">${t.waiting || t.shut ? '' : `<label class="bgtick"><input type="checkbox" data-bgtie="${i}"${t.strong ? ' checked' : ''}><span class="sr-only">Tick this tie</span></label>`}
    ${lineHtml(`${ROW_TITLE.likely} ${t.payNos.length > 1 ? `${t.payNos.length} payments` : t.payNos.map(nw).join('')}`, [short(first.d), ...(t.payNos.length > 1 ? t.payNos : []), ...(t.bps || [])].filter(Boolean).map(nw).concat(first.desc ? [esc(first.desc)] : []).join(' · '),
      `${t.cash ? CASH_CHIP : ''}${t.keys.length > 1 ? chip(`${t.keys.length} lines, one payment`) : ''}${t.copy ? chip(`Its copy ${nw(t.copy)} was undone`) : ''}${t.claude ? chip('Suggested by Claude') : ''}${t.check ? chip('From the money check') : ''}${t.other || t.check ? `<span class="bxwhy">${[t.other ? esc(t.why) : '', t.check ? 'Check it before you tick it' : ''].filter(Boolean).join('. ')}</span>` : ''}${t.waiting ? `<span class="apchip wait">${esc(t.waiting)}</span>` : ''}`, t.bank,
      `<div class="fix">${facts([['Bank line', t.keys.map((k) => line(k, t.keys.length > 1)).join('<br>')], ['Payment', t.payNos.map(nw).join(', ')], ['Member', (t.bps || []).map(nw).join(', ')], ['Why', why(t)]])}</div>
      ${shutHtml(t)}${t.mem && !t.shut ? actsHtml([`<button class="link inl" type="button" data-bgforget="${i}" aria-label="Forget that this payer pays for ${esc(t.mem.bp)}">Forget this payer</button>`], false) : ''}`)}</div>`; }).join('')}
    <p class="muted">${esc(todoWords(g.todo))} A tie is a note that the bank line is this payment's money: no money moves.</p></div>`;
}

/** The rows of Do next, kept on the answer (r.next, r.likely): the list, its heading and the "still to tidy up" line count the same. */
function nextOf(r) {
  const g = r.gap, likely = likelyTies(r).ties;
  likely.forEach((t) => { if (t.waiting || t.shut) t.strong = false; }); // as likelyHtml: asked already
  r.likely = likely;
  return r.next = nextList(g.groups, [...g.ties.filter((t) => t.tier === 'certain').map((t) => ({ t, i: -1 })), ...likely.map((t, i) => ({ t, i }))]);
}
/**
 * 2.106.0, Do next: every row to fix, the largest effect first (banknext.js), each opening to its card with the row's own buttons. A match
 * has its one button here too: the sure ones are all tied together as before, a likely one is sent to a different full admin by itself.
 */
export function nextHtml(r) {
  const g = r.gap, list = nextOf(r), sure = g.ties.filter((t) => t.tier === 'certain' && !t.shut), by = new Map(g.groups.map((x) => [x.id, x])), me = { super: superAdmin() };
  if (!list.length) return '<p class="msg ok">Nothing to fix. Nice work.</p>';
  const todo = (it) => (it.t && it.gid === 'certain' ? '' : it.x.todo || (by.get(it.gid) || {}).todo || '');
  const card = (it) => {
    const { t, x, gid } = it, btns = t ? tieBtns(it, sure.length) : rowBtns(gid, x, Number(it.code.split(':')[1])), hint = !t && HINTS[x.hint], said = t ? tieSaid(t) : '', shut = shutHtml(t || x);
    return nextCard(it, { warn: `${hint ? `<p class="msg warn">${esc(hint[1])}</p>` : ''}${said ? `<p class="nxsaid">${said}</p>` : ''}`, btns: shut + actsHtml(btns, true), facts: t ? '' : rowFacts(gid, x, false), todo: shut ? '' : todoWords(t ? 'A tie is a note that the bank line is this payment\'s money: no money moves.' : todo(it)), eff: !!effectAsk(it, me) });
  };
  const shown = ALL ? list : list.slice(0, SHOWN);
  if (AT && !shown.some((it) => it.key === AT) && list.some((it) => it.key === AT)) shown.push(list.find((it) => it.key === AT)); // the open one is always there
  return `<div id="bg-next">${shown.map((it) => nextRowHtml(it, card(it), it.key === AT)).join('')}${list.length > shown.length ? `<button class="btn alt sm" type="button" id="bg-more">Show all ${list.length}</button>` : ''}</div>`;
}
/** The buttons of a match on Do next. One asked already has none: a different full admin approves it in Approvals. */
function tieBtns({ t, i, bps }, sure) {
  if (t.shut) return []; // 2.107.0
  if (t.waiting) return ['<button class="link inl" type="button" data-bxmain="inbox" data-go="inbox">Open Approvals</button>'];
  const main = i < 0 ? `<button class="link inl" type="button" ${mainAct('tienow')}>${sure > 1 ? `Tie the ${sure} sure ones now` : 'Tie it now'}</button>` : `<button class="link inl" type="button" data-bxmain="tie" data-bgtieone="${i}">Ask to tie it</button>`;
  return [main, ...(bps.length ? [`<button class="link inl" type="button" data-bp="${esc(bps[0])}">Open ${esc(bps[0])}</button>`] : []), ...(t.mem && i >= 0 ? [`<button class="link inl" type="button" data-bgforget="${i}" aria-label="Forget that this payer pays for ${esc(t.mem.bp)}">Forget this payer</button>`] : [])];
}

/** How many rows are drawn at first; the rest with Show all. */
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
  const main = MAIN[x.id], rows = x.id === 'certain' ? x.rows.filter((row) => row.keys.length) : x.rows, shown = rows.slice(0, SHOWN), n = x.id === 'certain' ? r.gap.ties.filter((t) => t.tier === 'certain' && !t.shut).length : 0;
  const label = n ? `Tie ${n} now` : main && x.id !== 'certain' && shown.length > 1 && shown.some((row) => !row.shut) ? main[1] : '';
  // 2.71.0: the group's one button; filled for the sure matches (they have no other), outlined where each row has its own.
  const btn = label ? `<button class="btn${n ? '' : ' alt'} sm" type="button" ${mainAct(main[2])}>${esc(label)}</button>` : '';
  // "How ticking works" is said once in a section, under its rows.
  const [bar, words] = tickButton(x.id, shown.filter((row) => !row.shut && tickable(x.id, row)).length).split('<details class="mhow">');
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
/** The list by kind: the sections by what to do, with their tick boxes (pure). */
export function kindHtml(r) {
  const s = sectionsOf(r.gap, countOf(r)), n = chipCounts(s.sections);
  const chip = (dir, label, k) => `<button type="button" class="chip2${dir ? '' : ' on'}" data-bxdir="${dir}" aria-pressed="${dir ? 'false' : 'true'}">${label}<b>${k}</b></button>`;
  return `${n.all ? `<div class="chips bxchipsbar">${chip('', 'All', n.all)}${chip('in', 'Money in', n.in)}${chip('out', 'Money out', n.out)}</div>` : '<p class="msg ok">Nothing to fix. Nice work.</p>'}
    ${s.sections.map((x) => sectionHtml(r, x)).join('')}`;
}
/** Under the list, folded (pure): Explained, and the sum that shows the list and Explained are the whole gap. Open when it does not add up. */
export function restHtml(r) {
  const g = r.gap, s = sectionsOf(g, countOf(r)), pct = shareExplained(g);
  return `${s.explained.groups.length ? `<details class="acc grp" id="bg-exp"><summary><span>Explained <span class="accn">· ${s.explained.n}${Math.round(s.explained.net) ? ` · ${net(s.explained.net)}` : ''}</span></span></summary>
      ${s.explained.groups.map((x) => `<h3 class="bxh">${esc(x.title)} <small>${x.count}${Math.round(x.net) ? ` · ${net(x.net)}` : ''}</small></h3><div class="card bxlist"><div class="bggrp" data-bggrp="${x.id}">${rowsHtml(r, x)}</div></div>`).join('')}</details>` : ''}
    <details class="acc grp" id="bg-sum"${s.ok ? '' : ' open'}><summary><span>What makes up the gap</span></summary><div class="card bxsum">${facts([...(g.sides ? [['The bank has more', rc(g.sides.bankMore)], ['The app has more', rc(g.sides.appMore)]] : []), ['To fix', net(s.fixNet)], ['Explained', net(s.explained.net)], ['Together', `<b>${net(s.all)}</b>`]])}
      <p class="bgnums"><span class="nw">Bank ${rc(g.bank)}</span> · <span class="nw">App ${rc(g.app)}</span> · <span class="nw">${g.apart ? `${rc(g.apart)} apart` : 'the same'}</span></p>
      ${s.ok ? '' : '<p class="msg err">The list does not add up to the gap. Tell a developer.</p>'}
      <div class="bgbar" role="img" aria-label="${esc(g.head.left)}"><span style="width:${pct}%"></span></div><p class="muted">${esc(g.head.left)}</p>${byAppHtml(g)}</div></details>`;
}
/** Everything of one statement by kind (pure): the list, Explained and the sum. */
export const listHtml = (r) => kindHtml(r) + restHtml(r);

function paint(r, id) {
  const g = r.gap, box = $('bg-out');
  if (!g) {
    box.innerHTML = `<div class="card"><p class="bgbig">No bank statement saved yet.</p><p class="muted">Download the statement from Capitec (the PDF, or the CSV file) and choose it here. It is read on this phone; every line is kept, for admins only.</p><label for="bg-f" class="btn">Choose the statement</label></div><div id="bg-didbox"></div>`;
    return;
  }
  const head = g.head, fixes = g.groups.filter((x) => x.fix).length, sides = g.sides || { bankMore: Math.max(0, g.toFix), appMore: Math.max(0, -g.toFix) }; // no sides from a server older than 2.103.0
  const look = chipCounts(sectionsOf(g, countOf(r)).sections).all; // the same count as the All button and the sections
  const st = r.statements.length > 1 ? `<label for="bg-st" class="bxst"><span>Statement</span><select id="bg-st">${r.statements.map((s) => `<option value="${esc(s.id)}"${s.id === g.id ? ' selected' : ''}>${esc(spanWords(s.from, s.to))}${s.lines ? '' : ' (lines not saved)'}</option>`).join('')}</select></label>` : `<p class="muted bxsmall">Statement ${esc(spanWords(g.from, g.to))}</p>`;
  const agree = !g.apart && !fixes && !sides.bankMore && !sides.appMore; // 2.80.0: nothing apart and nothing left
  const shut = closedWords(g.close); // 2.107.0
  const pick = (v, label) => `<button type="button" data-bxview="${v}" class="${v === VIEW ? 'on' : ''}" aria-pressed="${v === VIEW}">${label}</button>`;
  box.innerHTML = `<div class="card bghead${head.ok && (g.apart || !fixes) ? ' ok' : ''}">${shut ? headHtml(sides, st, 0, shut) : agree ? zeroApartHtml(g, 0, rc, markSvg()) + st : headHtml(sides, st, nextOf(r).length)}${closeHtml(g.close, { balanced: balanced(sides), sup: superAdmin() })}</div>
    ${look ? `<div class="bxdo"><h2 class="sec" id="bg-n"></h2>${look > 1 ? `<div class="tabs mtab" role="group" aria-label="Order">${pick('next', 'Biggest effect')}${pick('kind', 'By kind')}</div>` : ''}</div>` : ''}
    <div id="bg-list"></div>
    <div id="bg-didbox"></div>
    <label for="bg-f" class="btn alt">Upload a newer statement</label><p class="muted bxsmall">The PDF or the CSV file from Capitec. It is read on this phone.</p>
    ${restHtml(r)}
    <button class="btn alt" type="button" data-go="joinfees">Joining fees groups (before December 2026)${icon('chev', 'i ich')}</button>
    <details class="card fold"><summary><h2>How this works</h2></summary><p>Bank is the statement's closing balance. App is its opening balance plus what the app recorded in its dates.</p><p>The bank and the app should go up by the same amount over a statement. When they do not, Do next lists what to do, starting with what moves the two sides most. "Sure" means the reference or a payer you linked names the member and the amount agrees; "likely" means check it first. By kind shows the same lines in groups, to do several at once: Confirm, Say who paid, Match, Put right, Money out, and Explained. Tap a line to see its buttons.</p><p>"Paid twice?" and "Odd amount" on a line to record are hints only: ask the member. "2 lines, one payment" in Match: those lines add up to one payment. Totals and Excel, under the list, has the joining fees and contributions against the bank, and every line for Excel.</p><p>"Explained" lines are fine as they are (a date in another statement, a bank fee, a note an admin saved, R5 or less missing on a contribution that is accepted as paid in full). To fix and Explained together are always the whole gap.</p><p>"The bank has more" is money in the bank that the app does not have, or money out in the app that the bank does not show. "The app has more" is the other way round. They are never taken off each other: R1,000 each way is not R0. A bank line and the payment it looks like count as one.</p><p>A tie says which payment a bank line is. It never moves money and never confirms a payment. The app ties a line itself only when it is certain: the amount, the BP number (or a payer you linked) and the dates agree and nothing else fits; or the same member paid the same amount more than once and the lines and payments pair up in date order; or a cash batch's code and exact total are on the line. Put back takes a tie off; the app then leaves that line to you. A super admin can switch this off.</p><p>Tick all ticks every line in a list; the button says how many are ticked. Each ticked line still goes through the same steps and the same approvals as one on its own.</p><p>The app also suggests ties from a member's cellphone number in the reference, from what was read on the slip, and from payers it has seen before in ties you approved. These are only "likely": two admins decide. If it learned a payer wrongly, tap "Forget this payer".</p><p>Cash deposits (marked "Cash deposit") are looked for on the slip's date, one day either side, at exactly the slip's amount. The app ties one itself only when the BP number or the reference typed on the slip is in the line and nothing else fits. The depositor's name, or the times on several slips of the same amount and day (the bank lists a day's lines in order), only suggest a tie: two admins decide.</p><p>Claude can only suggest ties ("Suggested by Claude"). It never ties, approves or confirms anything.</p><p>Close this month: when each side is R50 or less, a super admin asks and a different full admin approves. Then nothing that changes its bank lines, their payments or the two sides is saved, until a super admin asks to re-open it, with a reason, and a different full admin approves. A longer statement can still be uploaded: only the lines of the closed month stay locked. A payment confirmed later with a paid date in the month can still move its numbers; the nightly check then says so.</p><p>The statement can be the PDF or the CSV file from the Capitec app. Either way it is kept only when every line adds up to the cent.</p></details>`;
  box.querySelectorAll('[data-bxview]').forEach((b) => { b.onclick = () => {
    if (VIEW === b.dataset.bxview) return;
    VIEW = b.dataset.bxview;
    box.querySelectorAll('[data-bxview]').forEach((c) => { const on = c === b; c.classList.toggle('on', on); c.setAttribute('aria-pressed', String(on)); });
    drawList(r, id);
  }; });
  drawList(r, id);
}
/** Draws the list the way it is chosen, and wires the whole page (wiring a button twice is the same as once). */
function drawList(r, id) {
  const box = $('bg-out'), list = $('bg-list'), old = box.querySelector('[data-bxsec="olddeps"]'); // 2.92.8: the old deposits stay on the page
  if (old) old.remove();
  list.innerHTML = VIEW === 'kind' ? kindHtml(r) : nextHtml(r);
  if (old) { const who = list.querySelector('[data-bxsec="who"]'); if (who) who.after(old); else box.querySelector('#bg-exp, #bg-sum').before(old); }
  // How many there are to do: a line and a payment that one match puts together are one of them; by kind, each under its own heading.
  if ($('bg-n')) $('bg-n').textContent = VIEW === 'kind' ? `To do (${chipCounts(sectionsOf(r.gap, countOf(r)).sections).all})` : closedWords(r.gap.close) ? `Left over (${r.next.length})` : `Do next (${r.next.length})`; // 2.107.0: in a closed month there is nothing to do
  wire(r, id);
  if (VIEW !== 'kind') wireNext(r, id);
}
/** Do next: one row open at a time (on a laptop it is beside the list), and "If you do this" read when a row is opened. */
function wireNext(r, id) {
  const box = $('bg-next'); if (!box) return;
  const by = new Map(r.next.map((it) => [it.key, it])), rows = [...box.querySelectorAll('.bxnext')];
  if ($('bg-more')) $('bg-more').onclick = () => { ALL = true; drawList(r, id); };
  beside(box, { page: 'bankgap', label: 'Do next' });
  rows.forEach((d) => { d.addEventListener('toggle', () => {
    if (!d.open) { if (AT === d.dataset.fold) AT = ''; return; }
    AT = d.dataset.fold; showEffect(r, by.get(AT));
    if (!panes()) rows.forEach((o) => { if (o !== d && o.open && !o.querySelector('input')) o.open = false; }); // a row with a form in it stays open
  }); });
  // On a laptop the first row is shown without a tap: what it does is read too (it is only a read; nothing is claimed or opened by it).
  const now = panes() ? rows.find((d) => d.open || d.classList.contains('shown')) : rows.find((d) => d.open);
  if (now) showEffect(r, by.get(now.dataset.fold));
}
/** Fills "If you do this" of one row (kept while this page is shown). No answer, or the app cannot know: no box, never a guess. */
async function showEffect(r, it) {
  const box = () => $('bg-out') && $('bg-out').querySelector(`[data-nxeff="${CSS.escape(it.key)}"]`), ask = it && effectAsk(it, { super: superAdmin() });
  if (!ask || !box() || it.eff) return;
  it.eff = true;
  box().innerHTML = '<p class="muted">Working out what this does…</p>';
  let e = null;
  try { e = (await run('adminBankEffect', { id: r.gap.id, ...ask }, false)).effect; } catch { it.eff = false; } // tried again when it is opened again
  const b = box(); if (b) b.innerHTML = effectHtml(e, effectFoot(it, aloneNow()));
}
// The window crosses the width of a laptop: the list is drawn again, with or without the opened row beside it.
let NOW = null;
onPanes(() => { if (S.cur === 'bankgap' && NOW && $('bg-next')) drawList(...NOW); });

function wire(r, id) {
  const box = $('bg-out'), g = r.gap, again = () => bankGapView(g.id || id);
  NOW = [r, id];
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
  if ($('bg-st')) $('bg-st').onchange = () => { OPEN.clear(); TOT = null; AT = ''; ALL = false; freshPane('bankgap'); bankGapView($('bg-st').value); };
  box.querySelectorAll('[data-bgmain]').forEach((b) => { b.onclick = async () => {
    const what = b.dataset.bgmain;
    if (what === 'upload') return $('bg-f').click();
    if (what === 'tienow') {
      try { const t = await run('adminAutoTie', {}, 'Tying…'); toast(`${t.tied} tied (${rc(t.amount)}).`, t.tied ? 'done' : 'hint'); } catch (e) { return toast(e); }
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
    run('adminPayerForget', { key: t.mem.key, bp: t.mem.bp }, 'Saving…').then(() => { toast('Forgotten.', 'done'); again(); }, (e) => toast(e));
  }; });
  const tb = box.querySelector('[data-bggrp="likely"] .bgties'); // 2.71.0: Tick all, and the count on the button
  if (tb) wireTicks(tb, 'likely', '[data-bgtie]', (n) => { const b = $('bg-tieall'); if (b && !b.dataset.sent) { b.textContent = tieLabel(n); b.disabled = !n; } });
  const askTies = async (ticked) => {
    const amount = ticked.reduce((t, x) => t + Math.abs(x.bank || 0), 0), one = ticked.length === 1;
    if (!(await askSure(`Tie ${ticked.length} bank ${one ? 'line' : 'lines'} (${rc(amount)}) to ${one ? 'its payment' : 'their payments'}? A different full admin approves ${one ? 'it' : 'them in one tap'}. No money moves.`, `Ask to tie ${ticked.length}`))) return false;
    try {
      const a = await run('adminTieAsk', { ties: ticked.map((t) => ({ keys: t.keys, payNos: t.payNos })), reason: `Bank and app, statement ${span(g)}` }, 'Sending…');
      const no = a.refused || [], sent = `${a.asked} ${a.asked === 1 ? 'tie waits' : 'ties wait'} for a different full admin (Approvals).`;
      toast(no.length ? `${a.asked} sent, ${no.length} not sent\n${no[0].why}.${a.asked ? ` ${sent}` : ''}` : `Sent: ${sent}`, no.length ? 'problem' : 'sent');
      return a.asked > 0;
    } catch (e) { toast(e); return false; }
  };
  if ($('bg-tieall')) $('bg-tieall').onclick = async () => {
    const ticked = [...box.querySelectorAll('[data-bgtie]')].filter((c) => c.checked).map((c) => r.likely[Number(c.dataset.bgtie)]).filter(Boolean);
    if (!ticked.length) return toast('Tick the ties that are right first.', 'hint');
    if (await askTies(ticked)) { const b = $('bg-tieall'); if (b) { b.disabled = true; b.dataset.sent = '1'; } }
  };
  // 2.106.0: one match by itself on Do next: the same ask, and the page is drawn again (it then says who approves it).
  box.querySelectorAll('[data-bgtieone]').forEach((b) => { b.onclick = async () => { const t = r.likely[Number(b.dataset.bgtieone)]; if (t && await askTies([t])) again(); }; });
  wireRows(r, again);
  wireByApp(again, r.gap); // 2.72.0
  wireClose(g, again); // 2.107.0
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
    run('adminTiePutBack', { key: b.dataset.bgback }, 'Saving…').then(() => { toast('Put back.', 'done'); again(); }, (e) => toast(e));
  }; });
  box.querySelectorAll('[data-bglines]').forEach((b) => { b.onclick = () => payLinesAsk(b.dataset.bglines, again); }); // 2.109.0
  box.querySelectorAll('[data-bgnote]').forEach((b) => { b.onclick = async () => {
    const [gid] = b.dataset.bgnote.split(':'), x = rowOf(b.dataset.bgnote), key = x && noteKey(gid, x); if (!key) return;
    const pay = key.startsWith('pay-') ? key.slice(4) : '';
    const note = await askText(pay ? `Why is ${pay} not in the bank?` : 'What is this bank line?', { label: `${rc(x.amount)} · ${pay ? `${pay}${x.bp ? ` for ${x.bp}` : ''}` : x.desc}. Your note is kept, and it moves to Explained. No money moves.`, ok: 'Save note', value: !pay && x.bp ? `${x.bp}: ` : '' });
    if (!note) return;
    run('adminSettleLines', { lines: [{ key, d: x.d, desc: pay ? `App payment ${pay}` : x.desc, amount: x.amount / 100, bp: x.bp || '', note }] }, 'Saving…').then(() => { toast('Saved.', 'done'); again(); }, (e) => toast(e));
  }; });
  // 2.92.4: a note taken off (was the line by line check's "Put back on the list"): the line or payment is back on the list. No money moves.
  box.querySelectorAll('[data-bgunnote]').forEach((b) => { b.onclick = async () => {
    if (!(await askSure('Take this note off? The line goes back on the list, under what to do. No money moves.', 'Take it off'))) return;
    run('adminSettleLines', { undo: b.dataset.bgunnote }, 'Saving…').then(() => { toast('Taken off.', 'done'); again(); }, (e) => toast(e));
  }; });
  box.querySelectorAll('[data-bgrec]').forEach((b) => { b.onclick = () => {
    const x = rowOf(b.dataset.bgrec), other = !!b.dataset.other; if (!x || !x.line) return; // 2.106.0: other, "It is someone else"
    const f = document.createElement('div'), save = withSecond('adminRecordFromStatement'), row = b.closest('details'), eff = b.closest('.nxcard') && b.closest('.nxcard').querySelector('.nxeff');
    if (other && eff) eff.remove(); // what it said was about the member the line names
    if (row) row.open = true; // also tapped for the admin by "Record 1 ticked line"
    b.closest('.mcact').replaceWith(f);
    const send = { amount: x.line.in, date: x.d, line: x.desc, amounts: [x.line.in, x.line.bal], key: x.keys[0], fee: x.line.fee };
    recordForm(f, { bp: (!other && x.bp) || undefined, askBp: other || !x.bp, fixed: { amount: x.line.in, date: x.d, line: x.desc }, saveLabel: 'Record it',
      save: (d) => save({ ...send, bp: d.bp || (other ? '' : x.bp), items: d.items, allowDup: d.allowDup === true }), done: () => setTimeout(again, 1500),
      isPay: (no) => run('adminLineIsPayment', { key: x.keys[0], no }, 'Saving…') }, recDeps); // 2.102.0: the member sent it already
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

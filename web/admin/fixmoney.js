// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.41.0, Fix the money (More > Tasks; was Repair tools, whose old name still opens it). The owner, 21 December 2026: the repair
// section "needs to be architected properly into a cool, simple and easy to understand section". 2.47.0 (the owner: "too long and
// unclear"): a short list, one line per problem (a failed nightly money check, or a fix with something to do); tap one to see what
// is wrong, what to do and what happens. Every fix has the same three steps: Check (nothing is saved), Send for approval with why,
// and a different full admin approves, in To do > Needs your approval (not here any more, so there is one place to approve). Only a
// super admin checks and sends (the server checks again, lib/adminfixmoney.js and each fix's own call). The one-off tools are a page
// of their own, Other tools (otherToolsView, More > Super admin). The words are in fixtext.js (tested).
// 2.71.0: the buttons of a money-out line sit side by side at their own width (were stretched), its note folded under "How this works".
// 2.106.0: a line to What Claude did (claudedid.js; 2.84.0: it was to Claude's proposals): Claude proposes, a full admin accepts, a different full admin confirms.
// 2.84.2: Claude's flags (claudeflags.js), warnings only: a full admin dismisses each with why.
// 2.90.0: it is part 2 of Money > Bank and fixes, "Checks on all records"; every row, step and call is the same.
// 2.92.6, checks made simple (the owner, 26 Dec 2026: the check drop-downs are "too information centric... the way it's displayed is
// tedious"): the one page for the checks. Its head says when the nightly check last ran, with Run it now (the Nightly check page is
// folded in here; its old name opens this page). The nightly checks show as a few lines (checklines.js): closed, what is wrong, the
// count, the amount and one button; opened, one line per thing found, each with its own button, and its facts behind "Facts". The
// checks that passed are one line, "11 of 14 fine"; the five quiet checks show only when they fail. The usedLine and holdChain repairs
// did their work: their rows are hidden here (the server keeps them, and anything of theirs waiting is in Approvals). Other tools (More,
// Super admin) are a fold at the end, "Other tools (super admin)", with the bank line keys and the old one-tap ties.
import { esc, fmtWhen, R } from './format.js';
import { S, $, superAdmin } from './state.js';
import { view, loading, run, toast, twoStep, sentToSecond, waitSlot, readFailed } from './shell.js';
import { icon } from './ui.js';
import { recountText } from './robotread.js';
import { loadBankSides, loadMoneyCheck, runMoneyCheckNow, shownCheck } from './nightcheck.js';
import { runCheckBtn } from './usedline.js';
import { askText } from './todoitems.js';
import { reasonHtml, reasonEl } from './reasons.js';
import { casesHtml, affectedHtml } from './casetext.js';
import { TOOLS, DROP, PLACEHOLDER, ABOUT, HIDDEN_TOOLS, checkText, hintRows, problemRows, toFix } from './fixtext.js';
import { checkLines, lineKey, fineWords, fineList, WHAT_TO_DO } from './checklines.js';
import { topUpSection } from './topup.js';
import { flagsInto } from './todomore.js';
import { bankHead } from './bankplaces.js'; // 2.90.0
import { listRow } from './moneytab.js';
import { oldDepsBox } from './olddeps.js'; // 2.92.8: the old deposits list is retired; its count and the closed ones
import { lookHtml, wireLook } from './autoties.js';
import { keysHtml } from './bankfix.js';
import { wireKeys } from './bankacts.js';

const tool = (id) => TOOLS.find((t) => t[0] === id);
/** The quick wins (26 Dec 2026): what each row's old "What happens" and "About this fix" said, once, at the bottom of the page (80 words at most). */
export const HOW = 'Each line is a nightly check that found something, or a repair. Tap a line: one line per thing found, each with its own button, and its facts behind Facts. A repair has three steps: Check (nothing is saved), Send for approval with a reason, and a different full admin approves it in Approvals. Nothing changes before that. A line goes away once the next nightly check finds it right.';

/**
 * 2.90.0: part 2 of Bank and fixes, "Checks on all records" (it was More > Fix the money): everything that looks at every record and not
 * at one statement, so its numbers are never added to the statement's. Read only when it is opened, and one after another, never all at
 * once (heavy reads together timed out on 23 December 2026): the repairs, the last nightly check (kept for 2 minutes, often read
 * already), payments smaller than their bank line, Claude's flags, then the old deposits typed by hand (2.92.8: a count that opens them on This statement, and the closed ones). Old ties and the bank line keys
 * are read when their fold is opened.
 * at: a line or row to open ('c-bank', 't-moneyOut'; an old check name, 'c-calls', opens its line), or 'tools' (the old Other tools page): its fold, open.
 */
export async function fixMoneyView(at = '') {
  view(`<section>${bankHead('fixmoney')}${waitSlot()}<p class="muted lead0">About every record, not only this statement. Not part of the statement's total.</p>
    <div id="fm">${loading()}</div><div id="fm-tu"></div><div id="fm-cf"></div><div id="dep"></div>
    <h2 class="sec">More pages</h2><div class="card mlist">${listRow('inbox', 'Approvals', 'What Claude suggests or proposes: accept, then confirm')}${listRow('bankgap', 'What Claude did', 'What, why, and Put back', 0, ' data-tab="did"')}</div>
    <details class="card fold"><summary><h2>How this works</h2></summary><p>${esc(HOW)}</p></details>
    ${superAdmin() ? toolsHtml(at === 'tools') : ''}</section>`);
  S.cur = 'fixmoney';
  const here = $('fm'), again = () => fixMoneyView(), left = () => !here.isConnected;
  if (superAdmin()) { wireLook(again); wireKeys(again); wireOther(); }
  if (at === 'tools' && $('fm-tools')) $('fm-tools').scrollIntoView({ block: 'start' });
  // 2.38.0: "Run the money check now" after a repair opens this page and runs it once (not again on Back).
  if (S.mcRunNow) { S.mcRunNow = false; await runMoneyCheckNow(); if (left()) return; }
  await load(/^c-/.test(at) ? lineKey(at.slice(2)) : at === 'tools' ? '' : at); if (left()) return;
  await topUpSection($('fm-tu')); if (left()) return;
  // 2.84.2: every flag Claude left (open, and dismissed in the last 30 days), with Dismiss (claudeflags.js).
  await flagsInto($('fm-cf'), { dismissed: true }); if (left()) return;
  await oldDepsBox();
}

/** The repairs (adminFixMoney), then the last nightly check (one after the other, never at the same moment). */
async function load(openKey = '') {
  const box = $('fm'); if (!box) return;
  let o;
  try { o = await run('adminFixMoney', {}, false); } catch (e) { readFailed(box, e, () => load(openKey)); return; }
  if (!box.isConnected) return;
  const mc = await loadMoneyCheck();
  if (box.isConnected) await loadBankSides(); // 2.106.0: the statement line says the two sides as they are now, as Bank and app
  if (!box.isConnected) return;
  paint(o || {}, mc, openKey);
  const row = openKey && [...box.querySelectorAll('[data-fmrow]')].find((r) => r.dataset.fmrow === openKey);
  if (row) row.scrollIntoView({ block: 'start' });
}

/**
 * The last nightly check for the lines: the full record (every check, passed or not) when it could be read, else what adminFixMoney
 * says (the failed checks, and how many passed).
 */
const nightly = (o, mc) => (mc && Array.isArray(mc.checks) ? mc
  : o.check ? { at: o.check.at, checks: [...(o.checks || []).map((c) => ({ ...c, status: 'fail' })), ...Array.from({ length: Number(o.check.passed || 0) }, (_, i) => ({ id: `passed${i}`, status: 'ok' }))] } : null);

/**
 * The page: its head (when the nightly check last ran, Run it now), how many things to fix, one line for each (a nightly check line
 * that failed, or a repair with something to do; tap to open it), what waits for approval as one line to Approvals, then one closed
 * line for everything that is fine.
 */
function paint(o, mc, openKey) {
  const c = shownCheck(nightly(o, mc)), k = checkLines(c), hidden = HIDDEN_TOOLS.map((id) => tool(id)[2]);
  const tools = problemRows(o).filter((r) => r.kind === 'tool' && !HIDDEN_TOOLS.includes(r.item.id));
  const waiting = o.waiting || [], forMe = waiting.filter((w) => !w.mine).length;
  const clear = [...(o.clear || []).filter((t) => !hidden.includes(t)), ...(o.clearNotes || [])];
  const when = c && c.at ? `Last run ${fmtWhen(c.at)}${c.by ? `, by ${c.by}` : ''}` : 'The nightly check has not run yet';
  const n = k.bad.length + tools.length;
  $('fm').innerHTML = `<div class="ckhead"><p class="muted">${esc(when)}</p><button class="mini alt" type="button" id="fm-run">Run it now</button></div>
    <p class="lead0"><b>${esc(toFix(n))}</b></p>
    ${n ? `<div class="fmlist">${k.bad.map((l) => lineHtml(l, lineKey(l.id) === openKey)).join('')}${tools.map((r) => rowHtml(r, r.key === openKey)).join('')}</div>` : ''}
    ${waiting.length ? `<button type="button" class="othert" data-go="todo" data-tab="second"><span class="tic" aria-hidden="true"><svg class="i"><use href="#i-check"/></svg></span><span class="tl">${forMe ? `Approvals: ${forMe} for you` : `Approvals: ${waiting.length} with another admin`}<small>Fixes already sent</small></span><svg class="i chev" aria-hidden="true"><use href="#i-chev"/></svg></button>` : ''}
    ${k.unchecked.length ? `<p class="msg warn">${k.unchecked.length} nightly ${k.unchecked.length === 1 ? 'check' : 'checks'} could not run: ${esc(k.unchecked.join(', '))}. Tap Run it now.</p>` : ''}
    ${k.total || clear.length ? `<details class="acc grp" id="fm-fine"><summary><span>${icon('check')} ${esc(k.total ? fineWords(k) : `${clear.length} fine`)}</span></summary>${[...(mc ? fineList(k) : []), ...clear].map((t) => `<p>${esc(t)}</p>`).join('')}</details>` : ''}`;
  $('fm-run').onclick = (ev) => twoStep(ev.target, async () => { if (await runMoneyCheckNow()) load(); });
  $('fm').querySelectorAll('[data-fmcheck]').forEach((b) => { b.onclick = () => check(b.dataset.fmcheck); });
  $('fm').querySelectorAll('[data-ckopen]').forEach((b) => { b.onclick = () => { const d = b.closest('.ckline').querySelector('details'); d.open = true; d.scrollIntoView({ block: 'start' }); }; });
  // Example C of the review: a repair's answer is there when its row is opened (the same dry run as Check; nothing is saved).
  $('fm').querySelectorAll('details.fmrow[data-fmrow^="t-"]').forEach((d) => d.addEventListener('toggle', () => {
    const id = d.dataset.fmrow.slice(2);
    if (d.open && !d.dataset.ran && superAdmin() && d.querySelector('[data-fmcheck]')) { d.dataset.ran = '1'; check(id); }
  }));
}

/** A line's amount ("R215"), when it has one, next to its one button (the verdict stays two lines at 320 px). */
const amountWords = (l) => (l.amount ? R(l.amount) : '');
/**
 * One nightly check line that failed (example A of the review). Closed: what is wrong, the count and the amount, and its one button
 * (it lands on the thing, or "See the N" opens the line). Opened: one line per thing found, each with its own button and its facts
 * behind "Facts"; at most one grey line under them; and what to do in full, folded.
 */
function lineHtml(l, open) {
  const key = lineKey(l.id), g = l.go;
  const one = g && g.open ? `<button class="mini alt" type="button" data-ckopen="${esc(key)}">${esc(g.label)}</button>` : goMini(g, 'mini');
  const full = [...new Set(l.checks.filter((c) => c.status === 'fail').map((c) => WHAT_TO_DO[c.id]).filter(Boolean))];
  return `<div class="ckline" data-fmrow="${esc(key)}"><details class="acc fmrow"${open ? ' open' : ''}><summary><span class="fmt">${esc(l.verdict)}</span><small class="chip warn">${l.count}</small></summary>
    <div class="fmbody"><div class="cklist">${l.items.map(itemHtml).join('')}</div>${l.note ? `<p class="muted ckgrey">${esc(l.note)}</p>` : ''}
    ${full.length ? `<details class="mhow"><summary>What to do, in full</summary>${full.map((t) => `<p>${esc(t)}</p>`).join('')}</details>` : ''}</div></details>
    ${one || amountWords(l) ? `<div class="ckgo">${amountWords(l) ? `<b class="ckamt">${esc(amountWords(l))}</b>` : ''}${one}</div>` : ''}</div>`;
}
/** A button that lands on a thing: a member (data-bp), a row of this page (data-ckto), or a page at its part (data-go, data-tab). */
function goMini(g, cls = 'mini alt') {
  if (!g) return '';
  const to = g.bp ? `data-bp="${esc(g.bp)}"` : g.to ? `data-go="fixmoney" data-tab="${esc(g.to)}"` : `data-go="${esc(g.go)}"${g.tab ? ` data-tab="${esc(g.tab)}"` : ''}`;
  return `<button class="${cls}" type="button" ${to}>${esc(g.label)}</button>`;
}
/** One thing found: what it is (and what is odd), its own button, and its facts behind a small "Facts" tap. */
function itemHtml(x) {
  return `<div class="ckitem"><p><b>${esc(x.head)}</b>${x.sub ? `<br><span class="muted">${esc(x.sub)}</span>` : ''}</p><div class="mcact">${goMini(x.go)}</div>
    ${x.facts.length ? `<details class="ckfacts"><summary>Facts</summary><dl class="cfacts">${x.facts.map(([f, v]) => `<div><dt>${esc(f)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl></details>` : ''}</div>`;
}

/** One repair with something to do: a line (what it is, how many), and inside it its one button and the check's answer. */
function rowHtml(r, open) {
  const chip = r.waiting ? '<small class="chip info">Sent</small>' : r.count ? `<small class="chip warn">${r.count}</small>` : '';
  return `<details class="acc fmrow" data-fmrow="${esc(r.key)}"${open ? ' open' : ''}><summary><span class="fmt">${esc(r.title)}</span>${chip}</summary><div class="fmbody">${toolBody(r.item)}</div></details>`;
}

/** Inside a fix: its line, its one button (Check, for super admins), the members, and the check's answer under it. */
function toolBody(t) {
  const act = t.waiting ? `<p>Nothing now. ${esc(t.waiting)} was sent and waits in Approvals.</p>`
    : t.needLines ? '<button class="btn" type="button" data-go="bankgap">Upload the statement</button>'
      : superAdmin() ? `<button class="btn" type="button" data-fmcheck="${esc(t.id)}">Check</button><p class="muted">See each one first. Nothing is saved.</p>` : '<p>Ask a super admin to check and send this fix.</p>';
  return `<div id="fm-${esc(t.id)}"><p>${esc(t.line || ABOUT[t.id] || '')}</p>${t.error ? `<p class="msg err">${esc(t.error)}</p>` : ''}${act}${(t.bps || []).length ? affectedHtml(t.bps) : ''}
    <div id="fmr-${esc(t.id)}"></div></div>`;
}
/* ---------- The shared steps: Check (the list), then Send for approval ---------- */

/** Check: the fix's own call with dryRun; nothing is saved. */
function check(id) {
  const t = tool(id); if (!t) return;
  return run(t[3], { dryRun: true }, 'Checking…').then((r) => result(id, r || {}), (e) => toast(e));
}

/** The check's answer, the same for every fix: the top line, the OK rows, the rows left with why, and the send step. */
function result(id, r) {
  const out = $(`fmr-${id}`); if (!out) return;
  const x = checkText(id, r);
  const list = (items) => casesHtml(items, (it) => (it.id && DROP[id] ? `<button class="mini alt" type="button" data-fmdrop="${esc(it.id)}">Drop ${esc(it.id)}</button>` : ''));
  const send = x.ready && !x.waiting ? `${reasonHtml(`fmw-${id}`, id, { label: 'Why (kept in the log)', attrs: `placeholder="${esc(PLACEHOLDER[id] || '')}"` })}
    <button class="btn" type="button" id="fms-${id}">Send for approval (${x.ready})</button><p class="muted">Nothing changes until a different full admin approves it, in Approvals.</p>` : '';
  out.innerHTML = `<div class="fmres"><p><b>${esc(x.head)}</b></p>${x.ok.length ? list(x.ok) : ''}${x.later ? `<p class="muted">${esc(x.later)}</p>` : ''}
    ${x.parts.map((p) => `<h3>${esc(p.title)} (${p.items.length})</h3>${list(p.items)}`).join('')}
    ${id === 'moneyOut' ? hintsHtml(r.hints) : ''}
    ${x.waiting ? `<p class="msg">Already waiting for a second admin (${esc(x.waiting)}).</p>` : ''}${send}${!x.ready && !x.waiting ? runCheckBtn() : ''}</div>`;
  out.querySelectorAll('[data-fmdrop]').forEach((b) => { b.onclick = async () => {
    const why = await askText(`Drop ${b.dataset.fmdrop}?`, { label: 'Why? (kept in the log)', reasons: 'drop', ok: 'Drop' });
    if (why == null) return;
    run(DROP[id], { id: b.dataset.fmdrop, reason: why }, 'Dropping…').then(() => { toast('Dropped', 'done'); check(id); }, (e) => toast(e));
  }; });
  const s = $(`fms-${id}`);
  if (s) s.onclick = () => {
    const why = $(`fmw-${id}`).value.trim();
    if (why.length < 3) { reasonEl(`fmw-${id}`).focus(); return toast('Say why (it is kept in the log).', 'hint'); }
    twoStep(s, () => run(tool(id)[3], { reason: why }, 'Sending…').then((a) => {
      if (!sentToSecond(a)) toast(`Sent to a second admin${a && a.no ? ` (${a.no})` : ''}. Nothing has changed yet.`, 'sent');
      load(`t-${id}`);
    }, (e) => toast(e)));
  };
  if (id === 'moneyOut') wireHints(r.hints);
}

/* ---------- Money out: the bank lines not suggested yet, with what a super admin can suggest for each ---------- */

function hintsHtml(hints) {
  const h = hintRows(hints);
  if (!h.lines.length) return '';
  return `<h3>Not suggested yet (${h.lines.length})</h3>
    ${h.months.map((m, i) => `<div class="mcrow"><p>${esc(m.text)}</p><div class="mcact"><button class="mini" type="button" data-fmchg="${i}">Suggest these charges</button></div></div>`).join('')}
    ${h.lines.map((l, i) => `<div class="mcrow"><p>${esc(l.text)}${l.fee ? `<br><span class="muted">${esc(l.fee.note)}</span>` : ''}</p><div class="mcact">${l.fee ? `<button class="mini" type="button" data-fmfee="${i}">${esc(l.fee.text)}</button>` : ''}${l.interest ? `<button class="mini" type="button" data-fmin="${i}">Bank interest</button>` : ''}${l.cost ? `<button class="mini alt" type="button" data-fmcost="${i}">Society cost…</button>` : ''}</div></div>`).join('')}
    <details class="mhow"><summary>How this works</summary><p>A suggestion is checked against the bank line when you tap Check: the amount must be exactly the line's. A payment to a family is not booked here: it is in the ledger when it is marked paid (Money, Families to pay). Money in with no member (bank interest) is booked here too; Record other money in the ledger is only for money not on a bank statement.</p></details>`;
}

function suggest(row) {
  return run('adminBookOutSuggest', { rows: [row] }, 'Saving…').then((r) => {
    const no = (r && r.refused) || [];
    if (no.length) return toast(no[0].why, 'problem');
    const old = ((r && r.skipped) || []).length > 0;
    toast(old ? 'Already suggested.' : 'Suggested. Check it, then send it for approval.', old ? 'hint' : 'done');
    check('moneyOut');
  }, (e) => toast(e));
}

function wireHints(hints) {
  const out = $('fmr-moneyOut'); if (!out) return;
  const h = hintRows(hints);
  out.querySelectorAll('[data-fmchg]').forEach((b) => { b.onclick = () => { const m = h.months[Number(b.dataset.fmchg)]; if (m) twoStep(b, () => suggest(m.row)); }; });
  out.querySelectorAll('[data-fmfee]').forEach((b) => { b.onclick = () => { const l = h.lines[Number(b.dataset.fmfee)]; if (l && l.fee) twoStep(b, () => suggest(l.fee.row)); }; });
  out.querySelectorAll('[data-fmin]').forEach((b) => { b.onclick = () => { const l = h.lines[Number(b.dataset.fmin)]; if (l && l.interest) twoStep(b, () => suggest(l.interest)); }; }); // 2.93.0
  out.querySelectorAll('[data-fmcost]').forEach((b) => { b.onclick = async () => {
    const l = h.lines[Number(b.dataset.fmcost)]; if (!l || !l.cost) return;
    const why = await askText('What was this cost?', { label: `${l.text}. For example: airtime for the help number, printing. Kept in the log.`, ok: 'Suggest' });
    if (why != null) suggest({ ...l.cost, reason: why });
  }; });
}

/* ---------- Other tools (2.47.0: a page of their own in More, Super admin; 2.92.6: a fold at the end of this page) ---------- */

/** The fold "Other tools (super admin)": the one-off tools, the bank line keys and the old one-tap ties. open: from the old page's name. */
function toolsHtml(open) {
  return `<details class="card fold" id="fm-tools"${open ? ' open' : ''}><summary><span class="fold-t"><h2>Other tools (super admin)</h2><small class="muted">Once in a while. Not needed for daily work.</small></span></summary>
    <div class="card"><h2 style="margin-top:0">Member list</h2><p>Rebuild the member list used by the admin screens from the member records.</p><button class="btn alt" type="button" id="t-ro">Rebuild member list</button></div>
    <div class="card"><h2 style="margin-top:0">Unpaid contributions</h2><p>Check unpaid contributions now (members have 5 days to pay) instead of waiting for the next automatic check.</p><button class="btn alt" type="button" id="t-hold">Check unpaid now</button></div>
    <div class="card"><h2 style="margin-top:0">Part payments</h2><p>Count a member's part payments again from their confirmed payments, for example after an undo lost money an earlier payment put towards a contribution. Only part payments change; you see what changes first.</p>
    <label for="t-bp">Member number</label><input id="t-bp" placeholder="BP-0101" autocomplete="off"><button class="btn alt" type="button" id="t-pc">Check part payments</button><div id="t-pr"></div></div>
    <div class="card"><h2 style="margin-top:0">Credit history</h2><p>Keep every member's full credit history (money paid ahead, and what it paid). Nobody's credit changes. Check first (nothing is saved), then save. It can be run again: nothing is added twice.</p>
    <button class="btn alt" type="button" id="t-cc">Check credit history</button><div id="t-cr"></div></div>
    ${lookHtml()}${keysHtml()}</details>`;
}

function wireOther() {
  $('t-ro').onclick = () => run('adminRebuildRoster', {}, 'Rebuilding…').then((r) => toast(`Done: ${r.members} members.`, 'done'), (e) => toast(e));
  $('t-hold').onclick = () => run('adminRunHoldCheck', {}, 'Checking…').then((r) => toast(`${r.onHold} member(s) put on hold.`, 'done'), (e) => toast(e));
  // 2.30.0: keep the full credit history (adminCreditHistory): check (counts only, no names), then save.
  const creditLines = (r) => [`${r.dryRun ? 'To keep' : 'Kept'}: ${r.copied} lines copied from ${r.members} members' records${r.rebuilt ? `, and ${r.rebuilt} older lines put back for ${r.rebuiltMembers} members` : ''}.`,
    r.members ? 'Nobody\'s credit changes.' : 'Nothing to do: every member\'s credit history is already kept.'].map((l) => `<p>${esc(l)}</p>`).join('');
  if ($('t-cc')) $('t-cc').onclick = () => run('adminCreditHistory', { dryRun: true }, 'Checking…').then((r) => {
    $('t-cr').innerHTML = `<div class="card">${creditLines(r)}${r.members ? '<button class="btn" type="button" id="t-cs">Save credit history</button>' : ''}</div>`;
    if ($('t-cs')) $('t-cs').onclick = (ev) => twoStep(ev.target, () => run('adminCreditHistory', {}, 'Saving…')
      .then((x) => { $('t-cr').innerHTML = `<div class="card">${creditLines(x)}</div>`; toast('Saved', 'done'); }, (e) => toast(e)));
  }, (e) => toast(e));
  // 2.22.4: count part payments again (adminRecountParts): check first, then save what was shown.
  const lines = (r, saved) => recountText(r, saved).map((l) => `<p>${esc(l)}</p>`).join('');
  $('t-pc').onclick = () => run('adminRecountParts', { bp: $('t-bp').value, dryRun: true }, 'Checking…').then((r) => {
    $('t-pr').innerHTML = `<div class="card">${lines(r)}${(r.changes || []).length ? '<button class="btn" type="button" id="t-ps">Save these part payments</button>' : ''}</div>`;
    if ($('t-ps')) $('t-ps').onclick = (ev) => twoStep(ev.target, () => run('adminRecountParts', { bp: r.bp, seen: r.seen }, 'Saving…')
      .then((s) => { $('t-pr').innerHTML = `<div class="card">${lines(s, true)}</div>`; toast('Saved', 'done'); }, (e) => toast(e)));
  }, (e) => toast(e));
}

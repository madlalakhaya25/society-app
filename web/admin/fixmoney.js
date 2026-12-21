// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.41.0, Fix the money (More > Tasks; was Repair tools, whose old name still opens it). The owner, 21 December 2026: the repair
// section "needs to be architected properly into a cool, simple and easy to understand section". One page for full admins that
// shows only what is wrong now, grouped by what an admin sees (bank lines, payments, credit, support holds, money out): the failed
// nightly money checks, each fix with something to do (a count and one line), and the fixes waiting for a second admin, which can be
// approved here as in Needs a second admin. Fixes with nothing to do are folded into All clear. Every fix has the same three steps:
// Check (nothing is saved), Send for approval with why, and a different full admin approves; only a super admin checks and sends
// (the server checks again, lib/adminfixmoney.js and each fix's own call). The one-off tools are under Other tools (#t-adv). The
// words are in fixtext.js (tested).
import { esc, fmtWhen } from './format.js';
import { S, $, superAdmin } from './state.js';
import { view, backMore, loading, run, toast, twoStep, sentToSecond, kv } from './shell.js';
import { icon } from './ui.js';
import { recountText } from './robotread.js';
import { WHAT_TO_DO } from './nightcheck.js';
import { runCheckBtn } from './usedline.js';
import { askText, fixDoneNote } from './todoitems.js';
import { TOOLS, DROP, PLACEHOLDER, ABOUT, checkText, hintRows, checkLine, groupsOf } from './fixtext.js';

const tool = (id) => TOOLS.find((t) => t[0] === id);

export function fixMoneyView() {
  view(`<section>${backMore()}<h1>Fix the money</h1>
    <p class="muted">What is wrong with the money now, and how to put it right. Every fix is the same: <b>Check</b> (nothing is saved), <b>Send for approval</b> with why, then a <b>different full admin approves</b>. Nothing changes before that.</p>
    <div id="fm">${loading()}</div>${otherTools()}</section>`);
  S.cur = 'fixmoney';
  wireOther();
  load();
}

async function load() {
  const box = $('fm'); if (!box) return;
  let o;
  try { o = await run('adminFixMoney', {}, false); } catch (e) { box.innerHTML = `<p class="msg err">${esc(e.message)}</p>`; return; }
  if ($('fm')) paint(o || {});
}

/** The page: the money check line, then each group with something in it, then All clear. */
function paint(o) {
  // 2.42.1: clearNotes, lines also clear (bank lines already in the ledger as one other money entry), shown under the titles.
  const groups = groupsOf(o), clear = [...(o.clear || []), ...(o.clearNotes || [])];
  const note = S.fmNote ? `<div class="card"><p class="msg ok">${esc(S.fmNote)}</p>${runCheckBtn()}</div>` : '';
  S.fmNote = '';
  const head = `<div class="card"><p>${esc(checkLine(o.check))}${o.check && o.check.at ? ` <span class="muted">Last run ${esc(fmtWhen(o.check.at))}.</span>` : ''}</p><button class="btn alt" type="button" data-go="nightcheck">Open the money check</button></div>`;
  const notSuper = o.super === false ? '<p class="muted">Only a super admin can check and send these fixes. You can approve the ones waiting for a second admin.</p>' : '';
  const body = groups.length ? groups.map((g) => `<h2 class="sec">${esc(g.title)}</h2>${g.waiting.map(waitCard).join('')}${g.checks.map(checkCard).join('')}${g.tools.map(toolCard).join('')}`).join('')
    : `<div class="card"><p class="msg ok">Nothing to fix now.</p></div>`;
  const allClear = clear.length ? `<details class="card fold"><summary><h2>All clear <span class="chip ok">${clear.length}</span></h2></summary>${clear.map((t) => `<p>${icon('check')}${esc(t)}</p>`).join('')}</details>` : '';
  $('fm').innerHTML = note + head + notSuper + body + allClear;
  S.fmWaiting = o.waiting || [];
  wire();
}

/** A fix waiting for a second admin: what, why, who asked; Approve and Not accepted (not for the admin who asked). */
function waitCard(w) {
  const tried = w.lastTry ? `<p class="msg err">Last try: ${esc(w.lastTry)} Nothing was changed. If it cannot be made any more, choose Not accepted.</p>` : '';
  return `<div class="card"><h2 style="margin-top:0">${esc(w.no)} · ${esc(w.label)} <span class="chip info">Waiting</span></h2>${kv([['What', w.summary], ['Why', w.reason], ['Asked by', `${w.askedBy || ''}${w.at ? ` · ${fmtWhen(w.at)}` : ''}`]])}${tried}
    ${w.mine ? '<p class="muted">You asked for this. A different full admin must approve it.</p>'
    : `<p class="muted">Check it against the records before you approve. Both names are kept in the log.</p><button class="btn" type="button" data-fmok="${esc(w.no)}">Approve</button><button class="btn alt" type="button" data-fmno="${esc(w.no)}">Not accepted</button>`}</div>`;
}

/** A nightly money check that found something: how many, the first ones, and what to do. */
function checkCard(c) {
  return `<div class="card"><h2 style="margin-top:0">${esc(c.title)} <span class="chip warn">${c.count} found</span></h2>
    ${(c.items || []).length ? `<details><summary>See ${c.items.length < c.count ? `the first ${c.items.length}` : c.count === 1 ? 'it' : 'them'}</summary><ul class="mclist">${c.items.map((it) => `<li>${esc(it)}</li>`).join('')}</ul></details>` : ''}
    <p class="muted"><b>What to do:</b> ${esc(WHAT_TO_DO[c.id] || 'Ask a developer.')}</p></div>`;
}

/** A fix with something to do: its count and line, what it does, and Check (super admins). */
function toolCard(t) {
  return `<div class="card" id="fm-${esc(t.id)}"><h2 style="margin-top:0">${esc(t.title)}${t.count ? ` <span class="chip warn">${t.count}</span>` : ''}</h2>
    ${t.line ? `<p>${esc(t.line)}</p>` : ''}${t.error ? `<p class="msg err">${esc(t.error)}</p>` : ''}<p class="muted">${esc(ABOUT[t.id] || '')}</p>
    ${t.waiting ? `<p class="msg">Waiting for a second admin (${esc(t.waiting)}): above, and in Needs a second admin.</p>` : ''}
    ${t.needLines ? '<button class="btn alt" type="button" data-go="reconcile">Open the bank statement check</button>' : ''}
    ${superAdmin() ? `<button class="btn alt" type="button" data-fmcheck="${esc(t.id)}">Check</button>` : ''}<div id="fmr-${esc(t.id)}"></div></div>`;
}

function wire() {
  const box = $('fm'); if (!box) return;
  box.querySelectorAll('[data-fmcheck]').forEach((b) => { b.onclick = () => check(b.dataset.fmcheck); });
  box.querySelectorAll('[data-fmok]').forEach((b) => { b.onclick = () => twoStep(b, () => decide(b.dataset.fmok, true, '')); });
  box.querySelectorAll('[data-fmno]').forEach((b) => { b.onclick = async () => {
    const note = await askText(`${b.dataset.fmno}: not accepted?`, { label: 'Why? (the admin who asked sees this)', ok: 'Not accepted', danger: true });
    if (note != null) decide(b.dataset.fmno, false, note);
  }; });
}

function decide(no, ok, note) {
  return run('adminFixDecide', { no, decision: ok ? 'confirmed' : 'rejected', note }, 'Saving…').then((r) => {
    toast(ok ? 'Approved and done' : 'Not accepted');
    S.fmNote = ok ? `${no} is done. ${fixDoneNote(r && r.result) || ''}`.trim() : `${no}: not accepted. Nothing was changed.`;
    load();
  }, (e) => { toast(e.message, 'err'); load(); });
}

/* ---------- The shared steps: Check (the list), then Send for approval ---------- */

/** Check: the fix's own call with dryRun; nothing is saved. */
function check(id) {
  const t = tool(id); if (!t) return;
  return run(t[3], { dryRun: true }, 'Checking…').then((r) => result(id, r || {}), (e) => toast(e.message, 'err'));
}

/** The check's answer, the same for every fix: the top line, the OK rows, the rows left with why, and the send step. */
function result(id, r) {
  const out = $(`fmr-${id}`); if (!out) return;
  const x = checkText(id, r);
  const list = (items) => `<ul class="mclist">${items.map((it) => `<li>${esc(it.text)}${it.id && DROP[id] ? ` <button class="mini alt" type="button" data-fmdrop="${esc(it.id)}">Drop</button>` : ''}</li>`).join('')}</ul>`;
  const send = x.ready && !x.waiting ? `<label for="fmw-${id}">Why (kept in the log)</label><input id="fmw-${id}" placeholder="${esc(PLACEHOLDER[id] || '')}" autocomplete="off">
    <button class="btn" type="button" id="fms-${id}">Send for approval (${x.ready})</button><p class="muted">Nothing changes until a different full admin approves it, here or in Needs a second admin.</p>` : '';
  out.innerHTML = `<div class="fmres"><p><b>${esc(x.head)}</b></p>${x.ok.length ? list(x.ok) : ''}${x.later ? `<p class="muted">${esc(x.later)}</p>` : ''}
    ${x.parts.map((p) => `<h3>${esc(p.title)} (${p.items.length})</h3>${list(p.items)}`).join('')}
    ${id === 'moneyOut' ? hintsHtml(r.hints) : ''}
    ${x.waiting ? `<p class="msg">Already waiting for a second admin (${esc(x.waiting)}).</p>` : ''}${send}${!x.ready && !x.waiting ? runCheckBtn() : ''}</div>`;
  out.querySelectorAll('[data-fmdrop]').forEach((b) => { b.onclick = async () => {
    const why = await askText(`Drop ${b.dataset.fmdrop}?`, { label: 'Why? (kept in the log)', ok: 'Drop' });
    if (why == null) return;
    run(DROP[id], { id: b.dataset.fmdrop, reason: why }, 'Dropping…').then(() => { toast('Dropped'); check(id); }, (e) => toast(e.message, 'err'));
  }; });
  const s = $(`fms-${id}`);
  if (s) s.onclick = () => {
    const why = $(`fmw-${id}`).value.trim();
    if (why.length < 3) return toast('Say why (it is kept in the log).');
    twoStep(s, () => run(tool(id)[3], { reason: why }, 'Sending…').then((a) => {
      if (!sentToSecond(a)) toast(`Sent to a second admin${a && a.no ? ` (${a.no})` : ''}. Nothing has changed yet.`, 'info');
      load();
    }, (e) => toast(e.message, 'err')));
  };
  if (id === 'moneyOut') wireHints(r.hints);
}

/* ---------- Money out: the bank lines not suggested yet, with what a super admin can suggest for each ---------- */

function hintsHtml(hints) {
  const h = hintRows(hints);
  if (!h.lines.length) return '';
  return `<h3>Not suggested yet (${h.lines.length})</h3>
    ${h.months.map((m, i) => `<div class="mcrow"><p>${esc(m.text)}</p><div class="mcact"><button class="mini" type="button" data-fmchg="${i}">Suggest these charges</button></div></div>`).join('')}
    ${h.lines.map((l, i) => `<div class="mcrow"><p>${esc(l.text)}${l.fee ? `<br><span class="muted">${esc(l.fee.note)}</span>` : ''}</p><div class="mcact">${l.fee ? `<button class="mini" type="button" data-fmfee="${i}">${esc(l.fee.text)}</button>` : ''}${l.cost ? `<button class="mini alt" type="button" data-fmcost="${i}">Society cost…</button>` : ''}</div></div>`).join('')}
    <p class="muted">A suggestion is checked against the bank line when you tap Check: the amount must be exactly the line's. A payment to a family is not booked here: it is in the ledger when it is marked paid (Money, Families to pay).</p>`;
}

function suggest(row) {
  return run('adminBookOutSuggest', { rows: [row] }, 'Saving…').then((r) => {
    const no = (r && r.refused) || [];
    if (no.length) return toast(no[0].why, 'err');
    toast(((r && r.skipped) || []).length ? 'Already suggested.' : 'Suggested. Check it, then send it for approval.');
    check('moneyOut');
  }, (e) => toast(e.message, 'err'));
}

function wireHints(hints) {
  const out = $('fmr-moneyOut'); if (!out) return;
  const h = hintRows(hints);
  out.querySelectorAll('[data-fmchg]').forEach((b) => { b.onclick = () => { const m = h.months[Number(b.dataset.fmchg)]; if (m) twoStep(b, () => suggest(m.row)); }; });
  out.querySelectorAll('[data-fmfee]').forEach((b) => { b.onclick = () => { const l = h.lines[Number(b.dataset.fmfee)]; if (l && l.fee) twoStep(b, () => suggest(l.fee.row)); }; });
  out.querySelectorAll('[data-fmcost]').forEach((b) => { b.onclick = async () => {
    const l = h.lines[Number(b.dataset.fmcost)]; if (!l || !l.cost) return;
    const why = await askText('What was this cost?', { label: `${l.text}. For example: airtime for the help number, printing. Kept in the log.`, ok: 'Suggest' });
    if (why != null) suggest({ ...l.cost, reason: why });
  }; });
}

/* ---------- Other tools (once in a while; were on Repair tools): kept with their ids ---------- */

function otherTools() {
  return `<details class="acc grp" id="t-adv"><summary><span>Other tools</span></summary>
    <p>Rebuild the member list used by the admin screens from the member records.</p><button class="btn alt" type="button" id="t-ro">Rebuild member list</button>
    <p style="margin-top:16px">Check unpaid contributions now (members have 5 days to pay) instead of waiting for the next automatic check.</p><button class="btn alt" type="button" id="t-hold">Check unpaid now</button>
    <h2 style="margin-top:24px">Part payments</h2><p>Count a member's part payments again from their confirmed payments, for example after an undo lost money an earlier payment put towards a contribution. Only part payments change; you see what changes first.</p>
    <label for="t-bp">Member number</label><input id="t-bp" placeholder="BP-0101" autocomplete="off"><button class="btn alt" type="button" id="t-pc">Check part payments</button><div id="t-pr"></div>
    ${superAdmin() ? `<h2 style="margin-top:24px">Credit history</h2><p>Once, after 2.30.0: keep every member's full credit history (money paid ahead, and what it paid). This copies the lines they still have, and puts back older ones from confirmed payments, contributions paid from credit and credit changes. Nobody's credit changes. Check first (nothing is saved), then save. It can be run again: nothing is added twice. Super admins only.</p>
    <button class="btn alt" type="button" id="t-cc">Check credit history</button><div id="t-cr"></div>` : ''}</details>`;
}

function wireOther() {
  $('t-ro').onclick = () => run('adminRebuildRoster', {}, 'Rebuilding…').then((r) => toast(`Done: ${r.members} members.`), (e) => toast(e.message, 'err'));
  $('t-hold').onclick = () => run('adminRunHoldCheck', {}, 'Checking…').then((r) => toast(`${r.onHold} member(s) put on hold.`), (e) => toast(e.message, 'err'));
  // 2.30.0: keep the full credit history (adminCreditHistory): check (counts only, no names), then save.
  const creditLines = (r) => [`${r.dryRun ? 'To keep' : 'Kept'}: ${r.copied} lines copied from ${r.members} members' records${r.rebuilt ? `, and ${r.rebuilt} older lines put back for ${r.rebuiltMembers} members` : ''}.`,
    r.members ? 'Nobody\'s credit changes.' : 'Nothing to do: every member\'s credit history is already kept.'].map((l) => `<p>${esc(l)}</p>`).join('');
  if ($('t-cc')) $('t-cc').onclick = () => run('adminCreditHistory', { dryRun: true }, 'Checking…').then((r) => {
    $('t-cr').innerHTML = `<div class="card">${creditLines(r)}${r.members ? '<button class="btn" type="button" id="t-cs">Save credit history</button>' : ''}</div>`;
    if ($('t-cs')) $('t-cs').onclick = (ev) => twoStep(ev.target, () => run('adminCreditHistory', {}, 'Saving…')
      .then((x) => { $('t-cr').innerHTML = `<div class="card">${creditLines(x)}</div>`; toast('Saved'); }, (e) => toast(e.message, 'err')));
  }, (e) => toast(e.message, 'err'));
  // 2.22.4: count part payments again (adminRecountParts): check first, then save what was shown.
  const lines = (r, saved) => recountText(r, saved).map((l) => `<p>${esc(l)}</p>`).join('');
  $('t-pc').onclick = () => run('adminRecountParts', { bp: $('t-bp').value, dryRun: true }, 'Checking…').then((r) => {
    $('t-pr').innerHTML = `<div class="card">${lines(r)}${(r.changes || []).length ? '<button class="btn" type="button" id="t-ps">Save these part payments</button>' : ''}</div>`;
    if ($('t-ps')) $('t-ps').onclick = (ev) => twoStep(ev.target, () => run('adminRecountParts', { bp: r.bp, seen: r.seen }, 'Saving…')
      .then((s) => { $('t-pr').innerHTML = `<div class="card">${lines(s, true)}</div>`; toast('Saved'); }, (e) => toast(e.message, 'err')));
  }, (e) => toast(e.message, 'err'));
}

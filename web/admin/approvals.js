// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.87.0, Approvals (To do > Approvals, the screen 'inbox': 'approvals' is To do's Family changes; full admins): everything Claude left for a person to decide, in one place, grouped by kind with
// counts: Claude's proposals, its top-up suggestions and the top-ups from it waiting in To do, its bank line ties and repairs, its undo
// suggestions, its flags, and what it could not fix when asked. One line each (what, the BP and P numbers, rands, why). Tapping a line
// opens it here: its slip and bank line are shown (the server keeps that this admin opened them, and logs it). Tick and tap once:
// Accept (the first admin), Confirm (a different admin, only rows they opened: at most 10 that change money, 25 in all), or Turn down
// with one reason. The server checks every rule again for each row and says which went through and why the others did not
// (lib/adminapprovals.js). 2.87.2: when Open shows nothing (a slip that could not load), the row says so and nothing is kept as opened.
// The older pages stay; doing it by hand is still there, folded under "Do it by hand instead".
import { esc, R } from './format.js';
import { S, $ } from './state.js';
import { view, back, loading, run, toast, twoStep } from './shell.js';

const CHIPS = [['wrong', 'Wrong record'], ['fixed', 'Already fixed'], ['unsure', 'Not sure']];
/** Where a row's own page is, to do it by hand or see more. */
const PAGE = { prop: ['proposals', "Claude's proposals"], tus: ['fixmoney', 'Fix the money'], tuw: ['todo', 'To do'], tie: ['bankgap', 'Bank vs app'], rep: ['fixmoney', 'Fix the money'], undo: ['fixmoney', 'Fix the money'], fix: ['todo', 'To do'], flag: ['fixmoney', 'Fix the money'], ask: ['fixmoney', 'Fix the money'] };
const ticked = new Set();
const opened = new Set();
let last = null;

export function approvalsView() {
  view(`<section>${back('todo', 'To do')}<h1>Approvals</h1><div id="ap">${loading()}</div></section>`);
  S.cur = 'inbox';
  ticked.clear(); opened.clear();
  load();
}

async function load() {
  const box = $('ap'); if (!box) return;
  let o;
  try { o = await run('adminApprovals', {}, false); } catch (e) { box.innerHTML = `<p class="msg err">${esc(e.message)}</p>`; return; }
  last = o || {};
  for (const r of last.rows || []) if (r.opened) opened.add(r.key);
  if ($('ap')) paint(last);
}

const groupKey = (r) => (r.group === 'prop' ? `prop:${r.kind}` : r.group);
const STEP = { accept: 'Accept', confirm: 'Confirm', dismiss: 'Look and dismiss' };

/**
 * One line (the bank rows' look, Bank vs app): the tick, what it is with its BP and P numbers on the left and the rands on the right,
 * why, then what this admin may do next or why not, and Open (shows the slip and the bank line here).
 */
function rowHtml(r) {
  const may = r.next === 'accept' ? r.mayAccept : r.next === 'confirm' ? r.mayConfirm : 'yes';
  const can = may === 'yes';
  const isOpen = opened.has(r.key);
  // 2.85.2: a super admin who may confirm one of Claude's proposals as the admin it works for does it on its own card, one at a time.
  const over = r.mayOverride ? '<button class="link inl" type="button" data-go="proposals">Confirm on its card</button>' : '';
  return `<div class="bgrow mrow" data-aprow="${esc(r.key)}"><label class="bgtick"><input type="checkbox" data-aptick="${esc(r.key)}" aria-label="Tick ${esc(r.no || r.key)}"${ticked.has(r.key) ? ' checked' : ''}></label>
    <div class="mbody"><p class="mhead"><span>${esc(r.what)}</span>${r.amount ? `<b class="amt">${esc(R(r.amount))}</b>` : ''}</p>
    ${r.why ? `<p class="mwhy">Why: ${esc(r.why)}</p>` : ''}
    <p class="muted mdesc">${esc(STEP[r.next] || '')}${can ? '' : `: ${esc(may)}`}${r.next === 'confirm' && can && !isOpen ? '. Open it first.' : ''}</p>
    <div class="mcact mlinks"><button class="link inl" type="button" data-apopen="${esc(r.key)}" aria-expanded="false">${isOpen ? 'Opened ✓' : 'Open'}</button>${over}</div>
    <div class="apev" id="ape-${esc(r.key.replace(':', '_'))}" hidden></div></div></div>`;
}

function groupHtml(g, rows) {
  const mine = rows.filter((r) => groupKey(r) === g.key);
  const counts = [g.toAccept ? `${g.toAccept} to accept` : '', g.toConfirm ? `${g.toConfirm} to confirm` : '', g.toDismiss ? `${g.toDismiss} to look at` : ''].filter(Boolean).join(', ');
  const acceptAll = mine.some((r) => r.next === 'accept' && r.mayAccept === 'yes');
  const page = PAGE[mine[0] ? mine[0].group : ''] || null;
  // At 320 px: the summary is the short group name and its count only; what waits, the tools and the rows are in a card under it.
  const n = mine.filter((r) => r.next === 'accept' && r.mayAccept === 'yes').length;
  return `<details class="acc grp" open data-apgroup="${esc(g.key)}"><summary><span>${esc(g.label)} <small class="muted">${g.n}</small></span></summary>
    <div class="card"><p class="muted">${esc(counts)}</p>
    <div class="mlinks"><button class="link inl" type="button" data-aptickall="${esc(g.key)}">Tick all</button>
    ${acceptAll ? `<button class="link inl" type="button" data-apacceptkind="${esc(g.key)}">Accept all ${n}</button>` : ''}</div>
    ${mine.map(rowHtml).join('')}
    ${page ? `<details class="acc"><summary><span>Do it by hand instead</span></summary><div class="mlinks"><button class="link inl" type="button" data-go="${esc(page[0])}">Open ${esc(page[1])}</button></div></details>` : ''}
  </div></details>`;
}

function paint(o) {
  const rows = o.rows || [], groups = o.groups || [], lim = o.limits || {}, c = o.counts || {};
  $('ap').innerHTML = `<p class="muted lead0">Everything Claude left for a person. Claude only suggests. A full admin accepts; a different full admin opens it (tap Open: the slip and the bank line show here) and confirms. At most ${Number(lim.money || 10)} that change money in one Confirm, ${Number(lim.records || 25)} in all.</p>
    ${o.proposalsError ? `<p class="msg err">Claude's proposals could not be read: ${esc(o.proposalsError)}</p>` : ''}
    ${rows.length ? `<p><b>${Number(c.n || 0)} waiting</b>${c.toAccept ? ` · ${Number(c.toAccept)} you can accept` : ''}${c.toConfirm ? ` · ${Number(c.toConfirm)} you can confirm` : ''}</p>` : '<p class="msg ok">Nothing waiting. Claude has left nothing for a person.</p>'}
    <div class="card" id="ap-bar"${rows.length ? '' : ' hidden'}>
      <p id="ap-n" class="muted">Nothing ticked.</p>
      <button class="btn" type="button" id="ap-accept">Accept ticked</button>
      <button class="btn" type="button" id="ap-confirm">Confirm ticked</button>
      <details class="acc"><summary><span>Turn down ticked</span></summary>${CHIPS.map(([k, label]) => `<button class="btn alt sm" type="button" data-apreject="${k}">${label}</button>`).join(' ')}
        <label for="ap-note">Note (optional)</label><input id="ap-note" maxlength="120" autocomplete="off"></details>
    </div>
    ${groups.map((g) => groupHtml(g, rows)).join('')}
    <div id="ap-res"></div>`;
  wire(o);
  count();
}

/** What is ticked, and whether one tap may send it (the server checks again). */
function count() {
  const el = $('ap-n'); if (!el) return;
  const rows = (last.rows || []).filter((r) => ticked.has(r.key));
  const lim = last.limits || {};
  const money = rows.filter((r) => r.next === 'confirm' && r.changes === 'money').length;
  const notOpen = rows.filter((r) => r.next === 'confirm' && !opened.has(r.key)).length;
  el.textContent = rows.length ? `${rows.length} ticked${notOpen ? ` · ${notOpen} not opened yet (open before Confirm)` : ''}${money > Number(lim.money || 10) ? ` · more than ${Number(lim.money || 10)} that change money: Confirm sends at most ${Number(lim.money || 10)}` : ''}` : 'Nothing ticked.';
}

/** Show a row's slip and bank line (the server keeps that this admin opened it). */
function evHtml(ev) {
  const slips = (ev.slips || []).map((s) => `<p><a class="btn alt sm" href="${esc(s.url || s.drive)}" target="_blank" rel="noopener">Slip of ${esc(s.payNo)}${s.drive ? ' (Google Drive)' : ''}</a></p>`).join('');
  const lines = (ev.lines || []).map((l) => `<p class="muted">Bank line ${esc(l.d)}: ${esc(R(l.in))} in, balance ${esc(R(l.bal))}. ${esc(l.desc)}</p>`).join('');
  const facts = (ev.facts || []).map(([k, v]) => `<p class="muted">${esc(k)}: ${esc(v)}</p>`).join('');
  return `${slips || '<p class="muted">No slip.</p>'}${lines || '<p class="muted">No saved bank line.</p>'}${facts}`;
}

const failed = (e) => toast(e.message, 'err');
/** Which went through and why the others did not. */
function said(r, word) {
  const res = (r && r.results) || [], bad = res.filter((x) => !x.ok), good = res.filter((x) => x.ok);
  const box = $('ap-res');
  if (box) box.innerHTML = `<div class="card"><p><b>${good.length} of ${res.length} ${esc(word)}</b></p>
    ${good.map((x) => `<p class="muted">✓ ${esc(x.key.split(':')[1])}${x.text ? `: ${esc(x.text)}` : ''}</p>`).join('')}
    ${bad.map((x) => `<p class="msg err">${esc(x.key.split(':')[1])}: ${esc(x.error)}</p>`).join('')}</div>`;
  toast(`${good.length} of ${res.length} ${word}`, bad.length ? 'err' : 'ok');
}
function send(step, keys, b, extra = {}) {
  if (!keys.length) return toast('Tick at least one.');
  const word = { accept: 'accepted', confirm: 'confirmed', reject: 'turned down' }[step];
  twoStep(b, () => run('adminApprovalsDecide', { step, keys, ...extra }, 'Sending…').then((r) => {
    ticked.clear(); S.approvals = null; // To do's count is read again
    load().then(() => said(r, word));
  }, failed));
}

function wire(o) {
  const box = $('ap');
  box.querySelectorAll('[data-aptick]').forEach((c) => { c.onchange = () => { if (c.checked) ticked.add(c.dataset.aptick); else ticked.delete(c.dataset.aptick); count(); }; });
  box.querySelectorAll('[data-aptickall]').forEach((b) => {
    b.onclick = () => {
      const g = b.dataset.aptickall;
      const keys = (o.rows || []).filter((r) => groupKey(r) === g).map((r) => r.key);
      const all = keys.every((k) => ticked.has(k));
      keys.forEach((k) => (all ? ticked.delete(k) : ticked.add(k)));
      box.querySelectorAll('[data-aptick]').forEach((c) => { c.checked = ticked.has(c.dataset.aptick); });
      count();
    };
  });
  box.querySelectorAll('[data-apopen]').forEach((b) => {
    b.onclick = () => {
      const key = b.dataset.apopen, el = $(`ape-${key.replace(':', '_')}`);
      if (!el) return;
      if (!el.hidden) { el.hidden = true; b.setAttribute('aria-expanded', 'false'); return; }
      run('adminApprovalOpen', { key }, 'Opening…').then((ev) => {
        el.innerHTML = evHtml(ev || {}); el.hidden = false; b.setAttribute('aria-expanded', 'true');
        opened.add(key); b.textContent = 'Opened ✓'; count();
      }, (e) => {
        // 2.87.2: nothing was shown, so nothing is kept as opened; the row says why ("Could not load the slip; try again.").
        el.innerHTML = `<p class="msg err" role="alert">${esc(e.message || 'Could not load the slip; try again.')}</p>`; el.hidden = false;
        b.setAttribute('aria-expanded', 'true'); failed(e);
      });
    };
  });
  box.querySelectorAll('[data-apacceptkind]').forEach((b) => {
    b.onclick = () => send('accept', (o.rows || []).filter((r) => groupKey(r) === b.dataset.apacceptkind && r.next === 'accept' && r.mayAccept === 'yes').map((r) => r.key), b);
  });
  const acc = $('ap-accept');
  if (acc) acc.onclick = () => send('accept', [...ticked].filter((k) => (o.rows || []).some((r) => r.key === k && r.next === 'accept')), acc);
  const conf = $('ap-confirm');
  if (conf) conf.onclick = () => {
    const keys = [...ticked].filter((k) => (o.rows || []).some((r) => r.key === k && r.next === 'confirm'));
    const notOpen = keys.filter((k) => !opened.has(k));
    if (notOpen.length) return toast(`Open ${notOpen.map((k) => k.split(':')[1]).slice(0, 5).join(', ')} first: tap Open on each line.`);
    send('confirm', keys, conf);
  };
  box.querySelectorAll('[data-apreject]').forEach((b) => { b.onclick = () => send('reject', [...ticked], b, { chip: b.dataset.apreject, note: ($('ap-note') || {}).value || '' }); });
}

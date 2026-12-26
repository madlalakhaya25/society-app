// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.84.0, Claude's proposals (Fix the money > Claude's proposals; full admins). Claude proposes a fix it may (the first kind: a
// confirmed payment set to the amount the bank and the slip show); a full admin accepts it (A); a different full admin opens the
// slip and the bank line on the card and confirms it (B), at most 10 at once. Never the admin Claude works for as B, never the admin
// who recorded what it corrects, never anyone about their own membership. "Not right" turns it down with a reason. A confirmed change
// can be put back within 30 days, by the same two steps. The server checks everything again (lib/adminproposals.js); this page only
// shows what each admin may do. Super admins switch it on or off here.
// 2.85.0, the bank-line tools (three kinds, each off until a super admin switches it on; no money moves, members see nothing new):
// a waiting copy of money already counted removed, a bank line tied to money paid ahead an admin added by hand, and a cash payment's
// method set to what its bank line shows. The card says each in plain words.
// 2.85.2: an admin who can never confirm an accepted one (they accepted it, recorded what it corrects, Claude works for them, it is about
// their own membership) reads why at the top of the card, with no Open buttons (propwait.js); To do counts what waits for each admin.
// The owner's decision of 25 Dec 2026: a super admin Claude works for may confirm as B (mayOverride), with a reason and the tick, held
// responsible; the card says so, and a confirmed one shows who did it and why.
// 2.86.0: a confirmed payment moved from the bank line it is on to its own free line (off until switched on; no money moves). The card
// has both lines: B opens the old one and the new one (and the slip), then confirms. When the old line fits money added by hand, the
// done card says so (Claude proposes tying them next).
// 2.87.1: setting a method has its own limits (300 waiting, 300 made a day), shown on their own line. Super admins can switch on the
// clean-up limits next to the switch (higher limits for at most 30 days; they end by themselves).
// 2.88.9 (26 Dec 2026: the owner accepted Q-0150 to Q-0167, and only the away third admin could confirm them): the admin who accepted one
// can take the accept back ("Take back my accept"); a super admin can take back another admin's accept, with a reason. It waits to be
// accepted again, by anyone. The server checks it again and logs it.
// 2.91.7 (the owner, 26 Dec 2026, "tools that do the same job? ... use one"): the switch lists only the kinds Claude may still propose
// (the server sends them). Retired: a top-up proposal, undoing money inside another payment and untying a second line (none was made;
// their words stay). No new turning down of a waiting payment or booking of a bank line; one already made still shows here and can be put back.
import { esc, fmtWhen, fmtDate, R } from './format.js';
import { S, $, superAdmin, aloneNow } from './state.js';
import { mayOpen, cantConfirmText, OVERRIDE_MIN, OVERRIDE_TICK, overrideProblem, unacceptProblem } from './propwait.js';
import { view, back, loading, run, toast, twoStep } from './shell.js';

const CHIPS = [['wrong', 'Wrong record'], ['fixed', 'Already fixed'], ['unsure', 'Not sure']];
const STATUS = { proposed: 'Waiting for a first admin', accepted: 'Waiting for a second admin', running: 'Being made', confirmed: 'Done', asked: 'Top-up asked', rejected: 'Turned down', expired: 'Expired', stale: 'Out of date' };
const ticked = new Set();

export function proposalsView() {
  view(`<section>${back('inbox', 'Approvals')}<h1>Claude's proposals</h1><div id="qp">${loading()}</div></section>`);
  S.cur = 'proposals';
  S.propWait = null; // 2.85.2: To do asks again what waits for this admin once they come back
  ticked.clear();
  load();
}

async function load() {
  const box = $('qp'); if (!box) return;
  let o;
  try { o = await run('adminProposals', {}, false); } catch (e) { box.innerHTML = `<p class="msg err">${esc(e.message)}</p>`; return; }
  if ($('qp')) paint(o || {});
}

/** What the card says the change is: the payment, the member's number, from and to. Never a name. */
const what = (p) => {
  const c = p.change || {}, t = p.target || {}, kind = p.ofKind || p.kind;
  const who = `${t.payNo ? `${esc(t.payNo)} · ` : ''}${esc(t.bp || '')}`;
  // 2.85.0: the bank-line tools, in plain words (what confirming does, and that no money moves).
  if (kind === 'removeCopy') return `${who}: ${esc(R(c.amount))} waiting is a copy of ${/^P-/.test(String(c.copyOf || '')) ? `${esc(c.copyOf)} (already counted)` : `money paid ahead added by hand${c.day ? ` on ${esc(c.day)}` : ''}`}. ${p.kind === 'putBack' ? 'Putting it back: it waits for a check again.' : 'Confirming withdraws it quietly: nothing is counted and the member does not see it.'}`;
  if (kind === 'tieHandMoney') return `${who}: ${esc(R(c.amount))} paid ahead, added by hand${c.day ? ` on ${esc(c.day)}` : ''}, is this bank line. ${p.kind === 'putBack' ? 'Putting it back unties them.' : 'Confirming ties them, so Bank vs app shows them as one. No money moves.'}`;
  if (kind === 'moveToLine') return `${who}: ${esc(R(c.amount))} is on the bank line of ${esc(c.fromD || '')}; its own bank line is ${esc(c.toD || '')}${Number(c.fee) > 0 ? ` (a cash deposit, ${esc(R(c.fee))} more: the deposit fee, kept by the society)` : ''}. ${p.kind === 'putBack' ? 'Putting it back moves it to the first line again.' : 'Confirming moves it there and frees the old line. No money moves.'}`;
  // 2.88.0: the by-hand fixes. The member reads the reason from the list, translated (never Claude's words).
  if (kind === 'declinePending') return `${who}: ${esc(R(c.amount))} waiting is ${esc({ test: 'a bank test (under R5)', copy: `a copy of ${c.copyOf || ''}`, bank: `not in the bank (${(c.window || {}).from || ''} to ${(c.window || {}).to || ''})`, someone: "another member's money (its bank line names them)" }[c.code] || '')}. ${p.kind === 'putBack' ? 'Putting it back: it waits for a check again.' : 'Confirming rejects it; the member reads the reason from the list.'}`;
  if (kind === 'bookBankLine') return `Bank line ${esc(c.d || '')}: ${esc(R(c.amount))} ${c.dir === 'out' ? 'out' : 'in'}, ${c.reasonCode === 'interest' ? 'interest paid by the bank' : 'bank charges'}. ${p.kind === 'putBack' ? 'Putting it back books the same money the other way and frees the line.' : 'Confirming books it in the ledger as other money and ties the line to it.'}`;
  // 2.88.1: more by-hand fixes. 2.91.7: undoInsideCopy and untieSecondLine are retired (none was made); their words stay so an old
  // row would never read undefined amounts (the review of #360).
  if (kind === 'undoInsideCopy') return `${who}: ${esc(R(c.amount))} is money already inside ${esc(c.copyOf || '')} (${esc(R(c.qAmount))}, the whole bank line of ${esc(c.d || '')}). ${p.kind === 'putBack' ? 'Putting it back: it waits for a check again, and counts only when a different admin confirms it.' : 'Confirming undoes it as counted twice; anything it paid is owed again.'}`;
  if (kind === 'untieSecondLine') return `${who}: ${esc(R(c.amount))} is on two bank lines. ${p.kind === 'putBack' ? `Putting it back ties the line of ${esc(c.fromD || '')} to it again.` : `Confirming takes it off the line of ${esc(c.fromD || '')} and keeps it on the line of ${esc(c.toD || '')}. No money moves.`}`;
  if (kind === 'setPaidDate') return `${who}: paid date ${esc(c.was || 'none')} to ${esc(c.date || '')}, the date of its ${c.lineKey ? 'bank line' : 'slip'}. ${p.kind === 'putBack' ? `Putting it back sets ${esc(c.was || '')} again.` : 'No money moves.'}`;
  if (kind === 'setMethod') return `${who}: "${esc(c.was || 'Cash to an admin')}" to "${esc(c.method || '')}", as its bank line shows. ${p.kind === 'putBack' ? 'Putting it back sets it as it was.' : 'The amount does not change.'}`;
  return `${who}: ${esc(R(c.from))} to ${esc(R(c.to))}`;
};

function paint(o) {
  const list = o.list || [], waiting = list.filter((p) => ['proposed', 'accepted'].includes(p.statusNow)), done = list.filter((p) => !waiting.includes(p));
  const caps = o.caps || {}, today = o.today || {};
  const toConfirm = waiting.filter((p) => p.mayConfirm === 'yes' && !p.mayOverride); // 2.85.2: a super admin's own confirm is one at a time
  $('qp').innerHTML = `${switchHtml(o)}
    <p class="muted lead0">Claude only proposes. A full admin accepts, and a different full admin opens the slip and the bank line, then confirms${aloneNow() ? ' (you may confirm what you accepted: "Super admin confirms alone" is on)' : ''}. Members see only the new amount and "The amount was corrected to match the bank." The bank-line tools move no money, and members see nothing new.</p>
    <p class="muted">Today: ${Number(today.made || 0)} of ${Number(caps.made || 100)} made, ${esc(R(today.confirmed || 0))} of ${esc(R(caps.day || 2000))} confirmed. At most ${esc(R(caps.each || 500))} a proposal, ${Number(caps.waiting || 100)} waiting.${ownCapsText(o)}</p>
    ${waiting.length ? waiting.map(cardHtml).join('') : '<p class="msg ok">Nothing waiting.</p>'}
    ${toConfirm.length > 1 ? `<button class="btn" type="button" id="qp-many">Confirm the ticked ones</button>` : ''}
    ${done.length ? `<details class="acc grp"><summary><span>Decided (${done.length})</span></summary>${done.map(cardHtml).join('')}</details>` : ''}`;
  wire(o);
}

/** 2.87.1: the kinds with their own limits (setting a method), counted apart from the others. */
function ownCapsText(o) {
  const own = (o.caps || {}).own || {}, by = (o.today || {}).madeBy || {}, label = (k) => (k === 'setMethod' ? 'Setting a method' : ((o.kinds || []).find((x) => x.kind === k) || {}).label || k);
  return Object.entries(own).map(([k, c]) => ` ${esc(label(k))}, counted on its own: ${Number(by[k] || 0)} of ${Number(c.made || 0)} made today, at most ${Number(c.waiting || 0)} waiting.`).join('');
}

/** 2.87.1: the clean-up limits, next to the switch (super admins switch them; they end by themselves). */
function cleanupHtml(o) {
  const c = o.cleanup || {};
  const state = c.on ? `<p><span class="chip info">Clean-up limits on until ${esc(fmtDate(c.until))}</span>${c.by ? ` <small class="muted">by ${esc(c.by)}${c.at ? `, ${esc(fmtWhen(c.at))}` : ''}</small>` : ''}</p>`
    : '<p class="muted">Clean-up limits: off (the normal limits).</p>';
  const help = '<p class="muted">For the clean-up and balancing: 300 waiting and 300 made a day (500 and 500 for setting a method). R500 a proposal and R2,000 a day stay. They go back to normal by themselves at the end.</p>';
  if (!superAdmin()) return state;
  return `${state}${help}${c.on ? '<button class="btn alt" type="button" id="qp-cleanup" data-on="">Back to the normal limits now</button>'
    : `<label for="qp-cdays">For how many days (1 to ${Number(c.days || 30)})</label><input id="qp-cdays" type="number" min="1" max="${Number(c.days || 30)}" value="${Number(c.days || 30)}" inputmode="numeric"><button class="btn alt" type="button" id="qp-cleanup" data-on="1">Switch the clean-up limits on</button>`}`;
}

/** The switch: super admins only (off needs a reason, and waiting ones are frozen). */
function switchHtml(o) {
  const sw = o.sw || {};
  const state = o.on ? '<span class="chip ok">On</span>' : '<span class="chip warn">Off</span>';
  const kinds = (o.kinds || []).map((k) => `<p>${esc(k.label)}${k.changes === 'records' ? ' <small class="muted">(no money moves)</small>' : ''} ${k.on ? '<span class="chip ok">On</span>' : '<span class="chip warn">Off</span>'}${(sw.kinds || {})[k.kind] && sw.kinds[k.kind].auto ? ` <small class="muted">switched off by itself: ${esc(sw.kinds[k.kind].why || '')}</small>` : ''}${superAdmin() ? ` <button class="btn alt sm" type="button" data-qpkind="${esc(k.kind)}" data-on="${k.on ? '' : '1'}">${k.on ? 'Switch off' : 'Switch on'}</button>` : ''}</p>`).join('');
  return `<details class="acc grp" id="qp-sw"><summary><span>Claude's proposals ${state}</span></summary>
    ${sw.by ? `<p class="muted">${o.on ? 'Switched on' : 'Switched off'} by ${esc(sw.by)}${sw.at ? `, ${esc(fmtWhen(sw.at))}` : ''}${sw.why ? `. Why: ${esc(sw.why)}` : ''}</p>` : ''}
    ${kinds}
    ${cleanupHtml(o)}
    ${superAdmin() ? `<label for="qp-why">Why (to switch off)</label><input id="qp-why" maxlength="160" autocomplete="off"><button class="btn alt" type="button" id="qp-onoff" data-on="${o.on ? '' : '1'}">${o.on ? "Switch Claude's proposals off" : "Switch Claude's proposals on"}</button>` : '<p class="muted">A super admin switches this on or off.</p>'}</details>`;
}

function cardHtml(p) {
  const ev = p.evidence || {}, line = ev.line || {}, mine = p.mine || {};
  const why = (x) => (x && x !== 'yes' ? `<p class="muted">${esc(x)}</p>` : '');
  const status = `<span class="chip ${['confirmed', 'asked'].includes(p.statusNow) ? 'ok' : ['rejected', 'expired', 'stale'].includes(p.statusNow) ? 'warn' : 'info'}">${esc(STATUS[p.statusNow] || p.statusNow)}</span>`;
  const facts = [
    `<p><b>${esc(p.no)}</b> ${status}${p.kind === 'putBack' ? ` <small class="muted">puts back ${esc(p.of || '')}</small>` : ''}</p>`,
    `<p>${what(p)}</p>`,
    `<p class="muted">${esc(p.label || '')}${p.ofKind ? ` (${esc(p.ofKind === 'removeCopy' ? 'a removed copy' : p.ofKind === 'tieHandMoney' ? 'a bank line tied to money added by hand' : p.ofKind === 'moveToLine' ? 'a payment moved' : p.ofKind === 'declinePending' ? 'a payment turned down' : p.ofKind === 'bookBankLine' ? 'a bank line booked' : p.ofKind === 'undoInsideCopy' ? 'a payment undone' : p.ofKind === 'untieSecondLine' ? 'a second bank line untied' : p.ofKind === 'setPaidDate' ? 'a paid date set' : 'a method set')})` : ''}.${ev.from ? ` ${p.kind === 'untieSecondLine' ? 'Bank line to free' : 'Old bank line'} ${esc(ev.from.d || '')} ${esc(R(ev.from.in))} ·` : ''} ${ev.line ? `${ev.from ? (p.kind === 'untieSecondLine' ? 'Kept bank' : 'New bank') : 'Bank'} line ${esc(line.d || '')} ${esc(R(line.out ? line.out + (line.fee || 0) : line.in))}` : 'No bank line'}${ev.slipRead != null ? ` · slip read ${esc(R(ev.slipRead))}` : ''}${(ev.statements || []).length ? ` · saved statements: ${ev.statements.map((x) => `${esc(x.from)} to ${esc(x.to)} (${esc(String(x.count))} lines)`).join(', ')}` : ''}${(p.owes || []).length ? ` · owed again: ${esc(p.owes.join(', '))}` : ''}</p>`,
    `<p class="muted">Why: ${esc(p.reason || '')}</p>`,
    p.accepted ? `<p class="muted">Accepted by ${esc(p.accepted.by || '')}${p.accepted.at ? `, ${esc(fmtWhen(p.accepted.at))}` : ''}</p>` : '',
    p.confirmed ? `<p class="muted">Confirmed by ${esc(p.confirmed.by || '')}${p.confirmed.at ? `, ${esc(fmtWhen(p.confirmed.at))}` : ''}</p>` : '',
    p.alone ? `<p class="muted">Confirmed alone by a super admin.</p>` : '',
    p.confirmed && p.confirmed.override ? `<p class="msg infonote">Confirmed by super admin ${esc(p.confirmed.override.by || '')} as second admin (held responsible), although Claude works for them. Why: ${esc(p.confirmed.override.why || '')}</p>` : '',
    p.rejected ? `<p class="muted">Turned down by ${esc(p.rejected.by || '')}: ${esc((CHIPS.find((c) => c[0] === p.rejected.chip) || [])[1] || '')}${p.rejected.note ? `. ${esc(p.rejected.note)}` : ''}</p>` : '',
    p.staleWhy ? `<p class="muted">${esc(p.staleWhy)}</p>` : '',
    p.putBack ? `<p class="muted">Put back (${esc(p.putBack)}).</p>` : '',
    p.result && p.result.tied ? `<p class="muted">The old bank line was tied to ${esc(R(p.result.tied.amount))} added by hand on ${esc(p.result.tied.day || '')} in the same step. Nothing else to do for it.</p>` : '',
    p.result && p.result.held ? `<p class="muted">The old bank line cannot be recorded for ${esc(String(p.result.held.days || 30))} days: tie it to the right money (two admins), or put this back.</p>` : '',
    p.asked ? `<p class="muted">Top-up ${esc(p.asked.topUpNo || '')} asked by ${esc(p.asked.by || '')}. A different full admin confirms it in To do (never the admin Claude works for).</p>` : '',
  ].join('');
  let acts = '', top = '';
  if (p.statusNow === 'proposed') acts = p.mayAccept === 'yes' ? `<button class="btn" type="button" data-qpaccept="${esc(p.no)}">Accept</button>` : why(p.mayAccept);
  // 2.85.2: no Open buttons for an admin who could not confirm it after opening both: why, plainly, at the top of the card.
  if (p.statusNow === 'accepted' && !mayOpen(p)) top = `<p class="msg info">${esc(cantConfirmText(p.mayConfirm, p.needSlip, p.needFrom, p.needLine !== false, !!p.needStatement))}</p>`;
  else if (p.statusNow === 'accepted') {
    const opened = (p.needLine === false || !!mine.line) && (!p.needSlip || !!mine.slip) && (!p.needFrom || !!mine.from) && (!p.needStatement || !!mine.statement);
    acts = `${p.needSlip ? `<button class="btn alt" type="button" data-qpopen="${esc(p.no)}" data-what="slip"${mine.slip ? ' data-done="1"' : ''}>Open the slip</button>` : ''}
      ${p.needFrom ? `<button class="btn alt" type="button" data-qpopen="${esc(p.no)}" data-what="from"${mine.from ? ' data-done="1"' : ''}>Open the old bank line</button>` : ''}
      ${p.needLine === false ? '' : `<button class="btn alt" type="button" data-qpopen="${esc(p.no)}" data-what="line"${mine.line ? ' data-done="1"' : ''}>Open the ${p.needFrom ? 'new ' : ''}bank line</button>`}
      ${p.needStatement ? `<button class="btn alt" type="button" data-qpopen="${esc(p.no)}" data-what="statement"${mine.statement ? ' data-done="1"' : ''}>Open the bank statement</button>` : ''}<div class="qpline" id="qpl-${esc(p.no)}"></div>
      ${p.mayOverride ? overrideHtml(p, opened) : `<label class="check"><input type="checkbox" data-qptick="${esc(p.no)}"${opened ? '' : ' disabled'}><span>Tick to confirm with others</span></label>
        <button class="btn" type="button" data-qpconfirm="${esc(p.no)}"${opened ? '' : ' disabled'}>Confirm</button>`}`;
  }
  // 2.88.9: take the accept back (the server's mayUnaccept: 'own', or 'super' with a reason).
  if (p.statusNow === 'accepted' && p.mayUnaccept === 'own') acts += `<button class="btn alt" type="button" data-qpunaccept="${esc(p.no)}">Take back my accept</button><p class="muted">It waits to be accepted again, by any full admin.</p>`;
  if (p.statusNow === 'accepted' && p.mayUnaccept === 'super') {
    acts += `<details class="acc"><summary><span>Take back this accept</span></summary><p class="muted">As a super admin you can take back another admin's accept, so a different admin can accept it. Your reason is kept in the log.</p>
      <label for="qpu-${esc(p.no)}">Why (at least ${OVERRIDE_MIN} letters)</label><input id="qpu-${esc(p.no)}" maxlength="160" autocomplete="off">
      <button class="btn alt" type="button" data-qpunaccept="${esc(p.no)}" data-super="1">Take back this accept</button></details>`;
  }
  if (['proposed', 'accepted'].includes(p.statusNow)) {
    acts += `<details class="acc"><summary><span>Not right</span></summary>${CHIPS.map(([k, label]) => `<button class="btn alt sm" type="button" data-qpreject="${esc(p.no)}" data-chip="${k}">${label}</button>`).join(' ')}
      <label for="qpn-${esc(p.no)}">Note (optional)</label><input id="qpn-${esc(p.no)}" maxlength="160" autocomplete="off"></details>`;
  }
  if (p.statusNow === 'confirmed' && p.mayPutBack === 'yes') {
    acts += `<details class="acc"><summary><span>Put back</span></summary><label for="qpb-${esc(p.no)}">Why it goes back</label><input id="qpb-${esc(p.no)}" maxlength="160" autocomplete="off">
      <button class="btn alt" type="button" data-qpputback="${esc(p.no)}">Ask to put it back</button><p class="muted">A different full admin confirms it.</p></details>`;
  }
  return `<div class="card qpcard" data-qp="${esc(p.no)}">${top}${facts}${acts}</div>`;
}

/**
 * 2.85.2: the super admin Claude works for confirms as B: why (at least 10 letters) and the tick, then one button. One at a time (never
 * ticked with others). The server checks every other rule again.
 */
const overrideHtml = (p, opened) => `<p class="msg infonote">Claude works for you. As a super admin you may confirm this yourself as the second admin, and you are held responsible for it: your name and reason are kept and shown in This week.</p>
  <label for="qpo-${esc(p.no)}">Why you confirm it yourself (at least ${OVERRIDE_MIN} letters)</label><input id="qpo-${esc(p.no)}" maxlength="160" autocomplete="off">
  <label class="check"><input type="checkbox" id="qpot-${esc(p.no)}"><span>${esc(OVERRIDE_TICK)}</span></label>
  <button class="btn" type="button" data-qpover="${esc(p.no)}"${opened ? '' : ' disabled'}>Confirm as super admin</button>`;

const again = () => load();
const failed = (e) => toast(e.message, 'err');
/** Each result on its own: one that could not be made says why; the others are made. */
const said = (r, done) => {
  const bad = ((r && r.results) || []).filter((x) => !x.ok);
  if (bad.length) toast(bad.map((x) => `${x.no}: ${x.error}`).join(' · '), 'err'); else toast(done, 'ok');
};

function wire(o) {
  const box = $('qp');
  box.querySelectorAll('[data-qpaccept]').forEach((b) => { b.onclick = () => twoStep(b, () => run('adminProposalDecide', { step: 'accept', no: b.dataset.qpaccept }, 'Accepting…').then((r) => { said(r, r && r.results && r.results[0] && r.results[0].topUpNo ? `Top-up ${r.results[0].topUpNo} asked. A different full admin confirms it in To do.` : 'Accepted. A different full admin confirms it.'); again(); }, failed)); });
  box.querySelectorAll('[data-qpopen]').forEach((b) => {
    b.onclick = () => run('adminProposalOpen', { no: b.dataset.qpopen, what: b.dataset.what }, 'Opening…').then((r) => {
      if (r && (r.url || r.drive)) window.open(r.url || r.drive, '_blank', 'noopener'); // a slip moved to Google Drive opens there
      if (r && r.statement) { const el = $(`qpl-${b.dataset.qpopen}`), st = r.statement; if (el) el.insertAdjacentHTML('beforeend', `<p class="muted">Saved statements: ${(st.saved || []).map((x) => `${esc(x.from)} to ${esc(x.to)} (${esc(String(x.count))} lines)`).join(' · ') || 'none'}.</p><p class="muted">Money in ${esc(st.from)} to ${esc(st.to)}: ${(st.lines || []).length ? st.lines.map((l) => `${esc(l.d)} ${esc(R(l.in))} ${esc(l.desc)}`).join(' · ') : 'none on those days'}.</p>`); }
      if (r && r.line) { const el = $(`qpl-${b.dataset.qpopen}`); if (el) el.insertAdjacentHTML('beforeend', `<p class="muted">${r.old ? 'Old bank line' : 'Bank line'} ${esc(r.line.d)}: ${esc(R(r.line.in))} in, balance ${esc(R(r.line.bal))}. ${esc(r.line.desc)}</p>`); }
      const card = b.closest('.qpcard'); b.dataset.done = '1'; // 2.91.6: style.css draws the tick after its words
      const all = [...card.querySelectorAll('[data-qpopen]')].every((x) => x.dataset.done);
      if (all) card.querySelectorAll('[data-qpconfirm], [data-qptick], [data-qpover]').forEach((x) => { x.disabled = false; });
    }, failed);
  });
  box.querySelectorAll('[data-qptick]').forEach((c) => { c.onchange = () => { if (c.checked) ticked.add(c.dataset.qptick); else ticked.delete(c.dataset.qptick); }; });
  box.querySelectorAll('[data-qpconfirm]').forEach((b) => { b.onclick = () => twoStep(b, () => run('adminProposalDecide', { step: 'confirm', no: b.dataset.qpconfirm }, 'Confirming…').then((r) => { said(r, 'Confirmed. The change is made.'); again(); }, failed)); });
  box.querySelectorAll('[data-qpover]').forEach((b) => {
    b.onclick = () => {
      const no = b.dataset.qpover, why = (($(`qpo-${no}`) || {}).value || '').trim(), own = !!($(`qpot-${no}`) || {}).checked;
      const bad = overrideProblem(why, own); if (bad) return toast(bad, 'err');
      twoStep(b, () => run('adminProposalDecide', { step: 'confirm', no, override: { why, own } }, 'Confirming…').then((r) => { said(r, 'Confirmed. The change is made, with your name and reason.'); again(); }, failed));
    };
  });
  const many = $('qp-many');
  if (many) many.onclick = () => {
    const nos = [...ticked];
    if (!nos.length) return toast('Tick the ones you opened and checked.');
    if (nos.length > Number((o.caps || {}).confirmAtOnce || 10)) return toast(`Confirm at most ${Number((o.caps || {}).confirmAtOnce || 10)} at a time.`);
    twoStep(many, () => run('adminProposalDecide', { step: 'confirm', nos }, 'Confirming…').then((r) => { said(r, `Confirmed ${r && r.done} of ${nos.length}.`); ticked.clear(); again(); }, failed));
  };
  box.querySelectorAll('[data-qpreject]').forEach((b) => {
    b.onclick = () => twoStep(b, () => run('adminProposalDecide', { step: 'reject', no: b.dataset.qpreject, chip: b.dataset.chip, note: ($(`qpn-${b.dataset.qpreject}`) || {}).value || '' }, 'Saving…')
      .then(() => { toast('Turned down. Nothing changed.', 'ok'); again(); }, failed));
  });
  box.querySelectorAll('[data-qpunaccept]').forEach((b) => {
    b.onclick = () => {
      const no = b.dataset.qpunaccept, why = b.dataset.super ? (($(`qpu-${no}`) || {}).value || '').trim() : '';
      if (b.dataset.super) { const bad = unacceptProblem(why); if (bad) return toast(bad, 'err'); }
      twoStep(b, () => run('adminProposalDecide', { step: 'unaccept', no, ...(why ? { why } : {}) }, 'Saving…').then(() => { toast('Accept taken back. It waits to be accepted again.', 'ok'); again(); }, failed));
    };
  });
  box.querySelectorAll('[data-qpputback]').forEach((b) => {
    b.onclick = () => {
      const why = (($(`qpb-${b.dataset.qpputback}`) || {}).value || '').trim();
      if (why.length < 3) return toast('Say why it goes back (it is kept in the log).');
      twoStep(b, () => run('adminProposalPutBack', { no: b.dataset.qpputback, reason: why }, 'Sending…').then((r) => { toast(`Sent to a second admin (${r && r.no}). Nothing has changed yet.`, 'info'); again(); }, failed));
    };
  });
  const onoff = $('qp-onoff');
  if (onoff) onoff.onclick = () => {
    const on = !!onoff.dataset.on, why = ($('qp-why').value || '').trim();
    if (!on && why.length < 3) { $('qp-why').focus(); return toast('Say why (it is kept in the log).'); }
    twoStep(onoff, () => run('adminProposalSwitch', { on, reason: why }, 'Saving…').then(() => { toast(on ? 'Switched on' : 'Switched off. Waiting ones are frozen.', 'ok'); again(); }, failed));
  };
  const cleanup = $('qp-cleanup');
  if (cleanup) cleanup.onclick = () => {
    const on = !!cleanup.dataset.on, days = on ? Number(($('qp-cdays') || {}).value || 30) : undefined;
    if (on && !(Number.isInteger(days) && days >= 1 && days <= 30)) return toast('Choose 1 to 30 days.');
    twoStep(cleanup, () => run('adminProposalSwitch', { cleanup: on, ...(on ? { days } : {}) }, 'Saving…').then(() => { toast(on ? 'Clean-up limits on. They end by themselves.' : 'Back to the normal limits.', 'ok'); again(); }, failed));
  };
  box.querySelectorAll('[data-qpkind]').forEach((b) => {
    b.onclick = () => {
      const on = !!b.dataset.on, why = (($('qp-why') || {}).value || '').trim();
      if (!on && why.length < 3) { if ($('qp-why')) $('qp-why').focus(); return toast('Say why (it is kept in the log).'); }
      twoStep(b, () => run('adminProposalSwitch', { on, kind: b.dataset.qpkind, reason: why }, 'Saving…').then(() => { toast(on ? 'Switched on' : 'Switched off', 'ok'); again(); }, failed));
    };
  });
}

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
// 2.93.1 (26 Dec 2026): the switch, the limits and the history only. A waiting one shows where it stands, with no button: every yes, turn
// down and take back is in Approvals (approvals.js), with the slip and the bank line there. Put back stays here, on the decided ones.
// 2.105.0: two more kinds, each off until switched on: undoCounted (money counted that is not in the bank, or another member's; it cannot be
// put back) and pairCorrection (money out that only corrects payments counted too high, paired with them; records only).
import { esc, fmtWhen, fmtDate, R } from './format.js';
import { S, $, superAdmin } from './state.js';
import { mayOpen, cantConfirmText } from './propwait.js';
import { view, back, loading, run, toast, twoStep, readFailed } from './shell.js';

const CHIPS = [['wrong', 'Wrong record'], ['fixed', 'Already fixed'], ['unsure', 'Not sure']];
const STATUS = { proposed: 'Waiting for a first admin', accepted: 'Waiting for a second admin', running: 'Being made', confirmed: 'Done', asked: 'Top-up asked', rejected: 'Turned down', expired: 'Expired', stale: 'Out of date' };

export function proposalsView() {
  view(`<section>${back('inbox', 'Approvals')}<h1>Claude's proposals</h1><div id="qp">${loading()}</div></section>`);
  S.cur = 'proposals';
  S.propWait = null; // 2.85.2: To do asks again what waits for this admin once they come back
  load();
}

async function load() {
  const box = $('qp'); if (!box) return;
  let o;
  try { o = await run('adminProposals', {}, false); } catch (e) { readFailed(box, e, load); return; }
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
  // 2.105.0: money counted that is not in the bank or is another member's, and a correction with the payments it corrects.
  if (kind === 'undoCounted') return `${who}: ${esc(R(c.amount))} was counted, but ${c.code === 'someone' ? `its bank line names ${esc((t.bps || [])[0] || 'another member')}` : `it is not in the bank (${esc((c.window || {}).from || '')} to ${esc((c.window || {}).to || '')})`}. Confirming undoes it: ${esc((c.steps || []).join(' '))} It cannot be put back; the payment can be recorded again.`;
  if (kind === 'pairCorrection') return `${esc(c.no || '')}, ${esc(R(c.amount))} money out, only corrects ${esc((c.payNos || []).join(', '))}, counted too high. ${p.kind === 'putBack' ? 'Putting it back shows both sides in Bank vs app again.' : 'Confirming pairs them, so Bank vs app shows them as explained. No money moves.'}`;
  return `${who}: ${esc(R(c.from))} to ${esc(R(c.to))}`;
};

function paint(o) {
  const list = o.list || [], waiting = list.filter((p) => ['proposed', 'accepted'].includes(p.statusNow)), done = list.filter((p) => !waiting.includes(p));
  const caps = o.caps || {}, today = o.today || {};
  $('qp').innerHTML = `${switchHtml(o)}
    <p class="muted lead0">Claude only proposes; admins say yes or no in Approvals. Members see only the new amount and "The amount was corrected to match the bank." The bank-line tools move no money, and members see nothing new. Only "Undo money that should not count" takes money off a member; they see the payment as undone, and why.</p>
    <p class="muted">Today: ${Number(today.made || 0)} of ${Number(caps.made || 100)} made, ${esc(R(today.confirmed || 0))} of ${esc(R(caps.day || 2000))} confirmed. At most ${esc(R(caps.each || 500))} a proposal, ${Number(caps.waiting || 100)} waiting.${ownCapsText(o)}</p>
    ${waiting.length ? `<p class="muted">Waiting ones are in Approvals. <button class="link inl" type="button" data-go="inbox">Open Approvals</button></p>${waiting.map(cardHtml).join('')}` : '<p class="msg ok">Nothing waiting.</p>'}
    ${done.length ? `<details class="acc grp"><summary><span>Decided (${done.length})</span></summary>${done.map(cardHtml).join('')}</details>` : ''}`;
  wire();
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
  const ev = p.evidence || {}, line = ev.line || {};
  const status = `<span class="chip ${['confirmed', 'asked'].includes(p.statusNow) ? 'ok' : ['rejected', 'expired', 'stale'].includes(p.statusNow) ? 'warn' : 'info'}">${esc(STATUS[p.statusNow] || p.statusNow)}</span>`;
  const facts = [
    `<p><b>${esc(p.no)}</b> ${status}${p.kind === 'putBack' ? ` <small class="muted">puts back ${esc(p.of || '')}</small>` : ''}</p>`,
    `<p>${what(p)}</p>`,
    `<p class="muted">${esc(p.label || '')}${p.ofKind ? ` (${esc(p.ofKind === 'removeCopy' ? 'a removed copy' : p.ofKind === 'tieHandMoney' ? 'a bank line tied to money added by hand' : p.ofKind === 'moveToLine' ? 'a payment moved' : p.ofKind === 'declinePending' ? 'a payment turned down' : p.ofKind === 'bookBankLine' ? 'a bank line booked' : p.ofKind === 'undoInsideCopy' ? 'a payment undone' : p.ofKind === 'untieSecondLine' ? 'a second bank line untied' : p.ofKind === 'setPaidDate' ? 'a paid date set' : p.ofKind === 'pairCorrection' ? 'a correction paired' : 'a method set')})` : ''}.${ev.from ? ` ${p.kind === 'untieSecondLine' ? 'Bank line to free' : 'Old bank line'} ${esc(ev.from.d || '')} ${esc(R(ev.from.in))} ·` : ''} ${ev.line ? `${ev.from ? (p.kind === 'untieSecondLine' ? 'Kept bank' : 'New bank') : 'Bank'} line ${esc(line.d || '')} ${esc(R(line.out ? line.out + (line.fee || 0) : line.in))}` : 'No bank line'}${ev.slipRead != null ? ` · slip read ${esc(R(ev.slipRead))}` : ''}${(ev.statements || []).length ? ` · saved statements: ${ev.statements.map((x) => `${esc(x.from)} to ${esc(x.to)} (${esc(String(x.count))} lines)`).join(', ')}` : ''}${(p.owes || []).length ? ` · owed again: ${esc(p.owes.join(', '))}` : ''}</p>`,
    `<p class="muted">Why: ${esc(p.reason || '')}</p>`,
    (p.does || []).length ? `<p class="muted"><b>${p.statusNow === 'proposed' || p.statusNow === 'accepted' ? 'If you do this:' : 'What it would do, as worked out then:'}</b> ${esc(p.does.join(' '))}</p>` : '', // 2.105.0
    (p.proof || []).map((l) => `<p class="muted">${esc(l)}</p>`).join(''),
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
  // 2.85.2: an admin who could not confirm it reads why, plainly, at the top of the card (Approvals says the same).
  if (p.statusNow === 'accepted' && !mayOpen(p)) top = `<p class="msg info">${esc(cantConfirmText(p.mayConfirm, p.needSlip, p.needFrom, p.needLine !== false, !!p.needStatement))}</p>`;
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

const again = () => load();
const failed = (e) => toast(e);

function wire() {
  const box = $('qp');
  box.querySelectorAll('[data-qpreject]').forEach((b) => {
    b.onclick = () => {
      const note = (($(`qpn-${b.dataset.qpreject}`) || {}).value || '').trim();
      twoStep(b, () => run('adminProposalDecide', { step: 'reject', no: b.dataset.qpreject, chip: b.dataset.chip, note }, 'Turning down…').then(() => { toast('Turned down.', 'done'); again(); }, failed));
    };
  });
  box.querySelectorAll('[data-qpputback]').forEach((b) => {
    b.onclick = () => {
      const why = (($(`qpb-${b.dataset.qpputback}`) || {}).value || '').trim();
      if (why.length < 3) return toast('Say why it goes back (it is kept in the log).', 'hint');
      twoStep(b, () => run('adminProposalPutBack', { no: b.dataset.qpputback, reason: why }, 'Sending…').then((r) => { toast(`Sent to a second admin (${r && r.no}). Nothing has changed yet.`, 'sent'); again(); }, failed));
    };
  });
  const onoff = $('qp-onoff');
  if (onoff) onoff.onclick = () => {
    const on = !!onoff.dataset.on, why = ($('qp-why').value || '').trim();
    if (!on && why.length < 3) { $('qp-why').focus(); return toast('Say why (it is kept in the log).', 'hint'); }
    twoStep(onoff, () => run('adminProposalSwitch', { on, reason: why }, 'Saving…').then(() => { toast(on ? 'Switched on' : 'Switched off. Waiting ones are frozen.', 'done'); again(); }, failed));
  };
  const cleanup = $('qp-cleanup');
  if (cleanup) cleanup.onclick = () => {
    const on = !!cleanup.dataset.on, days = on ? Number(($('qp-cdays') || {}).value || 30) : undefined;
    if (on && !(Number.isInteger(days) && days >= 1 && days <= 30)) return toast('Choose 1 to 30 days.', 'hint');
    twoStep(cleanup, () => run('adminProposalSwitch', { cleanup: on, ...(on ? { days } : {}) }, 'Saving…').then(() => { toast(on ? 'Clean-up limits on. They end by themselves.' : 'Back to the normal limits.', 'done'); again(); }, failed));
  };
  box.querySelectorAll('[data-qpkind]').forEach((b) => {
    b.onclick = () => {
      const on = !!b.dataset.on, why = (($('qp-why') || {}).value || '').trim();
      if (!on && why.length < 3) { if ($('qp-why')) $('qp-why').focus(); return toast('Say why (it is kept in the log).', 'hint'); }
      twoStep(b, () => run('adminProposalSwitch', { on, kind: b.dataset.qpkind, reason: why }, 'Saving…').then(() => { toast(on ? 'Switched on' : 'Switched off', 'done'); again(); }, failed));
    };
  });
}

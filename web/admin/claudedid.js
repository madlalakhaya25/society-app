// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.106.0 (WO-12c), Bank and app > What Claude did: one closed row under Do next with how many, opening to each change that was made: what,
// why, who confirmed it and when, and Put back where there is one. It was the history on Claude's proposals page, which is only the
// switch and the limits now (More > Society settings > Claude's proposals). A change written straight into the database (before 2.105.0)
// is a row too, from the activity log; the app has no Put back for it, and the row says so. The server sends the rows and says what may be
// put back (lib/claudedid.js); Put back is the same ask as before: a different full admin confirms it, and nothing changes until then.
import { esc, fmtDate, fmtWhen, R } from './format.js';
import { S } from './state.js';
import { run, toast, twoStep, readFailed, loading } from './shell.js';
import { rowTitle } from './aprows.js';

const CHIPS = { wrong: 'Wrong record', fixed: 'Already fixed', unsure: 'Not sure' };
const STATUS = { rejected: 'Turned down', expired: 'Expired', stale: 'Out of date' };
/** What was done, in a few words, for the closed row (what was wrong is aprows.js PROP). A kind not known here shows the server's label. */
const DONE = { setAmount: 'Amount put right', amountDown: 'Amount put right', topUp: 'Top-up', removeCopy: 'Copy removed', tieHandMoney: 'Joined to its bank line', setMethod: 'Way of paying put right',
  moveToLine: 'Moved to its own bank line', declinePending: 'Payment turned down', bookBankLine: 'Booked in the ledger', undoInsideCopy: 'Copy undone', untieSecondLine: 'Second bank line taken off',
  setPaidDate: 'Paid date put right', undoCounted: 'Counted money undone', pairCorrection: 'Correction paired' };
const day = (d) => fmtDate(d) || String(d || '');
/** The amount on the right of a closed row, or ''. */
const amountOf = (p) => { const c = p.change || {}, n = c.amount ?? c.to; return n == null ? '' : R(n); };
/** 2.108.0: what a correction was paired with: payments, and money paid ahead added by hand (BP number, amount, day), which has no number of its own. */
const pairWords = (c) => [(c.payNos || []).join(', '), (c.hands || []).length ? `money added by hand for ${c.hands.map((h) => `${h.bp} (${R(h.amount)}, ${day(h.day)})`).join(', ')}` : ''].filter(Boolean).join(' and ');
/**
 * What a proposal is about and what making it did (pure): [the fact, what was done]. Numbers only, never a name. New kinds need their
 * words here; one without them shows its label.
 */
export function didWords(p) {
  const c = p.change || {}, t = p.target || {}, w = c.window || {}, a = R(c.amount);
  switch (p.kind) {
    case 'setAmount': case 'amountDown': case 'topUp': return [`${R(c.from)} to ${R(c.to)}.`, 'The member sees the new amount and "The amount was corrected to match the bank."'];
    case 'removeCopy': return [`${a} waiting was a copy of ${/^P-/.test(String(c.copyOf || '')) ? `${c.copyOf} (already counted)` : `money paid ahead added by hand${c.day ? ` on ${day(c.day)}` : ''}`}.`, 'It was withdrawn quietly: nothing was counted.'];
    case 'tieHandMoney': return [`${a} paid ahead, added by hand${c.day ? ` on ${day(c.day)}` : ''}, is this bank line.`, 'They were tied together. No money moved.'];
    case 'moveToLine': return [`${a} was on the bank line of ${day(c.fromD)}; its own bank line is ${day(c.toD)}${Number(c.fee) > 0 ? ` (a cash deposit, ${R(c.fee)} more: the deposit fee, kept by the society)` : ''}.`, 'It was moved there and the old line is free. No money moved.'];
    case 'declinePending': return [`${a} waiting was ${{ test: 'a bank test (under R5)', copy: `a copy of ${c.copyOf || 'another payment'}`, bank: `not in the bank (${day(w.from)} to ${day(w.to)})`, someone: "another member's money (its bank line names them)" }[c.code] || 'not this member\'s money'}.`, 'It was rejected; the member read the reason from the list.'];
    case 'bookBankLine': return [`Bank line ${day(c.d)}: ${a} ${c.dir === 'out' ? 'out' : 'in'}, ${c.reasonCode === 'interest' ? 'interest paid by the bank' : 'bank charges'}.`, 'It was booked in the ledger as other money and tied to its line.'];
    case 'undoInsideCopy': return [`${a} was money already inside ${c.copyOf || 'another payment'}.`, 'It was undone as counted twice.'];
    case 'untieSecondLine': return [`${a} was on two bank lines.`, `It was taken off the line of ${day(c.fromD)}. No money moved.`];
    case 'setPaidDate': return [`Paid date ${day(c.was) || 'none'} to ${day(c.date)}, the date of its ${c.lineKey ? 'bank line' : 'slip'}.`, 'No money moved.'];
    case 'setMethod': return [`"${c.was || 'Cash to an admin'}" to "${c.method || ''}", as its bank line shows.`, 'The amount did not change.'];
    case 'undoCounted': return [`${a} was counted, but ${c.code === 'someone' ? `its bank line names ${(t.bps || [])[0] || 'another member'}` : `it is not in the bank (${day(w.from)} to ${day(w.to)})`}.`, `It was undone. ${(c.steps || []).join(' ')} The payment can be recorded again.`.replace(/ +/g, ' ')];
    case 'pairCorrection': return [`${c.no || ''}, ${a} money out, only corrects ${pairWords(c)}, counted too high.`, 'They were paired. No money moved.'];
    default: return [String(p.label || ''), ''];
  }
}

const p1 = (t, cls = '') => (t ? `<p${cls ? ` class="${cls}"` : ''}>${t}</p>` : '');
const row = (title, sub, chip, amt, body) => `<div class="bxr didr"><details class="bxd"><summary><span class="bxt">${esc(title)}<small>${sub.filter(Boolean).map((x) => `<span class="nw">${esc(x)}</span>`).join(' · ')}</small>${chip ? `<small class="bxchips"><span class="chip">${esc(chip)}</span></small>` : ''}</span>${amt ? `<b class="amt">${esc(amt)}</b>` : ''}</summary><div class="bxbody">${body}</div></details></div>`;
/** One change, as a closed row that opens (pure). */
export function didRowHtml(x) {
  if (x.src === 'db') {
    return row(x.action || 'A change in the database', [day(x.at), 'written in the database'], '', '', `${p1(esc(x.details), 'didwhy')}
      <p class="muted">There is no Put back for this one: it was written straight into the database. To undo it, use the app's own buttons on the member or payment.</p>`);
  }
  const t = x.target || {}, made = x.statusNow === 'confirmed', [fact, done] = didWords(x), ev = x.evidence || {}, line = ev.line, c = x.confirmed, r = x.rejected, res = x.result || {};
  const by = (label, v) => (v && v.by ? p1(`${label} ${esc(v.by)}${v.at ? `, ${esc(fmtWhen(v.at))}` : ''}`, 'muted') : '');
  const body = `${p1(`${t.payNo ? `<b>${esc(t.payNo)}</b>: ` : ''}${esc(fact)}${made && done ? ` ${esc(done)}` : ''}`)}
    ${x.reason ? p1(`<b>Why:</b> ${esc(x.reason)}`, 'didwhy') : ''}
    ${line ? p1(`Bank line ${esc(day(line.d))}, ${esc(R(line.out ? line.out + (line.fee || 0) : line.in))}${ev.slipRead != null ? `. The slip read ${esc(R(ev.slipRead))}` : ''}`, 'muted') : ''}
    ${(x.does || []).length ? p1(`<b>${made ? 'What it did, as worked out then:' : 'What it would have done:'}</b> ${esc(x.does.join(' '))}`, 'muted') : ''}${(x.proof || []).map((l) => p1(esc(l), 'muted')).join('')}
    ${by('Accepted by', x.accepted)}${by('Confirmed by', c)}${x.alone ? p1('Confirmed alone by a super admin.', 'muted') : ''}
    ${c && c.override ? p1(`Confirmed by super admin ${esc(c.override.by)} as second admin (held responsible), although Claude works for them. Why: ${esc(c.override.why)}`, 'muted') : ''}
    ${res.tied ? p1(`The old bank line was tied to ${esc(R(res.tied.amount))} added by hand on ${esc(day(res.tied.day))} in the same step.`, 'muted') : ''}${res.held ? p1(`The old bank line cannot be recorded for ${esc(String(res.held.days || 30))} days: tie it to the right money (two admins), or put this back.`, 'muted') : ''}
    ${r ? p1(`Turned down by ${esc(r.by)}: ${esc(CHIPS[r.chip] || '')}${r.note ? `. ${esc(r.note)}` : ''}`, 'muted') : ''}${x.staleWhy ? p1(esc(x.staleWhy), 'muted') : ''}
    ${x.mayPutBack === 'yes' ? `<label for="qpb-${esc(x.no)}">Why it goes back</label><input id="qpb-${esc(x.no)}" maxlength="160" autocomplete="off">
      <button class="btn alt sm" type="button" data-qpputback="${esc(x.no)}">Put back</button><p class="muted">A different full admin confirms it. Nothing changes before that.</p>` : made && !x.putBack ? p1(x.kind === 'undoCounted' ? 'There is no Put back for this kind.' : `No Put back: ${esc(x.noBack || '')}`, 'muted') : ''}
    ${t.bp && /^BP-/.test(t.bp) ? `<button class="link inl" type="button" data-bp="${esc(t.bp)}">Open ${esc(t.bp)}</button>` : ''}`;
  const title = made ? DONE[x.kind] || x.label || 'A change' : rowTitle({ group: 'prop', kind: x.kind, what: x.label });
  return row(title, [t.bp || '', day(x.at), x.no], x.putBack ? `Put back (${x.putBack})` : x.person ? 'Asked by an admin' : made ? '' : STATUS[x.statusNow], amountOf(x), body);
}

const SHOWN = 20;
/** The fold's words and rows (pure). o: { did, notDone } from the server; all: every row, not only the newest. */
export function didHtml(o, all = false) {
  const did = (o || {}).did || [], not = (o || {}).notDone || [], shown = all ? did : did.slice(0, SHOWN);
  return `${did.length ? shown.map(didRowHtml).join('') : '<p class="muted">Nothing yet.</p>'}${did.length > shown.length ? `<button class="btn alt sm" type="button" id="cd-more">Show all ${did.length}</button>` : ''}
    ${not.length ? `<details class="bxmany didnot"><summary><span class="bxt">Not done<small>${not.length} turned down, expired or out of date</small></span></summary>${not.map(didRowHtml).join('')}</details>` : ''}
    <button class="link inl" type="button" data-go="society" data-tab="claude">Claude's switch and limits</button>`;
}
/** The closed fold: how many, and what is in it. */
export const didFold = (n, open = false) => `<details class="acc grp" id="bg-did"${open ? ' open' : ''}><summary><span>What Claude did${n == null ? '' : ` (${n})`}<small class="muted">What, why, and Put back</small></span></summary><div id="cd-out"></div></details>`;

/** The rows, kept 5 minutes for this admin and society, so the page draws them at once after a fix. */
const KEEP = 5 * 60 * 1000;
let KEPT = null, OPEN = false, ALL = false;
const kept = () => (KEPT && KEPT.who === S.me.email && KEPT.sid === S.sid && Date.now() - KEPT.at < KEEP ? KEPT.o : null);
/** Draws the fold into box (its place on the page). open: a link asked for it. The count shows once the rows are read, after the page. */
export async function didInto(box, open = false) {
  if (!box) return;
  if (open) OPEN = true;
  const paint = () => {
    const o = kept(); box.innerHTML = didFold(o ? o.did.length : null, OPEN);
    const d = box.firstElementChild, out = d.querySelector('#cd-out');
    if (o) { out.innerHTML = didHtml(o, ALL); wire(box, out); } else out.innerHTML = loading();
    d.addEventListener('toggle', (ev) => { if (ev.target === d) OPEN = d.open; });
  };
  paint();
  if (open) box.scrollIntoView({ block: 'start' });
  if (kept()) return;
  try { const o = await run('adminClaudeDid', {}, false); KEPT = { who: S.me.email, sid: S.sid, at: Date.now(), o }; } catch (e) {
    const out = box.isConnected && box.querySelector('#cd-out');
    if (out) readFailed(out, e, () => didInto(box));
    return;
  }
  if (box.isConnected) paint();
}
function wire(box, out) {
  const more = out.querySelector('#cd-more');
  if (more) more.onclick = () => { ALL = true; didInto(box); };
  out.querySelectorAll('[data-qpputback]').forEach((b) => {
    b.onclick = () => {
      const no = b.dataset.qpputback, inp = out.querySelector(`#qpb-${no}`), why = ((inp || {}).value || '').trim();
      if (why.length < 3) { if (inp) inp.focus(); return toast('Say why it goes back (it is kept in the log).', 'hint'); }
      twoStep(b, () => run('adminProposalPutBack', { no, reason: why }, 'Sending…').then((r) => { S.approvals = null; toast(`Sent to a second admin (${r && r.no}). Nothing has changed yet.`, 'sent'); KEPT = null; didInto(box); }, (e) => toast(e)));
    };
  });
}

// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.31.0, the checks and controls release: the nightly money check (supabase/functions/api/lib/nightcheck.js) for full admins.
// One calm line on the first screen of To do (2.56.0: an amber count, a small red one only for serious checks) opens this page: each check that failed, with
// the record numbers it found and what to do, and a button to run it now. It only shows numbers, never names; nothing is changed.
import { esc, fmtWhen, fmtDate } from './format.js';
import { S, $, full } from './state.js';
import { view, back, loading, run, toast } from './shell.js';
import { icon } from './ui.js';
import { beadIcon } from './beads.js';
import { casesHtml, affected, affectedHtml, goButton, newNames } from './casetext.js';
import { CHECK_ROW, checkGo } from './fixtext.js';

/** What an admin does about each check that failed: calm, plain steps. */
export const WHAT_TO_DO = {
  ledger: 'Open Money, Ledger: its check lists the same numbers. Entries are never changed; a developer puts a mistake right with a new entry.',
  credit: 'Money, Bank and fixes, Checks on all records: it finds credit used with no "Used for" line. Otherwise open the member (Find) and look at the credit history: a credit change (with a reason) puts it right.',
  calls: 'Open the member and the payment. If the payment was undone or never confirmed, the contribution is owed again. Ask a developer if it is not clear.',
  fee: 'Open the member: a joining fee marked paid should have a confirmed payment.',
  collected: 'Compare who paid the contribution (Money) with its confirmed payments. Ask a developer if the numbers do not add up.',
  // 2.55.13: a family paid more than its contribution collected now (usually a payment undone after the family was paid).
  paidOut: 'Open the support request and the contribution (Money): which payment was undone after the family was paid? The family keeps what they received. Tell the owner: the gap is covered by the fund or by members who still owe that contribution. Ask a developer before changing anything.',
  parts: 'A super admin: More, Super admin, Other tools, Part payments: type the member number and tap Check part payments. It counts them again from the confirmed payments and saves only after you look. A payment undone by hand: ask a developer.',
  // 2.41.0: money out (costs, bank charges, a bank fee on a payout) is booked from the statement in Fix the money.
  // 2.56.0: Bank vs app explains the gap group by group, each with one button.
  statement: 'Open Money, Bank and fixes: it shows what makes up the gap, line by line, by what you must do. If its lines are not saved, upload the statement there.',
  // The quick wins (26 Dec 2026): Claude's marks are on the Nightly check page, not "at the top of this page" (this is shown on Checks too).
  bank: 'On the statement they are under "In the app, not in the bank", or tied by the app. If one is not there, ask the member for the slip. Undo it only with a second admin. "Claude saw it on the statement": find it on the bank statement, then tap Yes, seen in the bank or Not seen on the Nightly check page.',
  twoOpen: 'Close the extra contribution, or ask a developer.',
  stopped: 'The app tries again by itself. If it is still here tomorrow, open the members named, and ask a developer. Do not pay the family.',
  robotLines: 'Claude saved these bank lines as dealt with, with a reason from the list. Look at each on the bank statement and save it yourself if it is right.',
  boost: 'Open the support request (Help to finish) and the member\'s credit history. Gifts and money given back are only made by the app: ask a developer, and do not change credit by hand for it.',
  early: 'Open the member: Kept for Help to finish and the credit history. Early help is only kept, used and given back by the app: ask a developer, and do not change credit by hand for it.',
};

/**
 * 2.56.0 (the owner, 23 Dec 2026: "the red money check banner is a bit in your face"): the checks that are serious enough for a small
 * red badge: a family paid more than was collected, the ledger or a member's credit not adding up. Everything else is a calm row.
 */
export const SERIOUS = Object.freeze(['paidOut', 'ledger', 'credit']);
/** Cents as "R1,344.30". */
const rands = (c) => { const a = Math.abs(Math.round(Number(c) || 0)); return `R${String(Math.floor(a / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${String(a % 100).padStart(2, '0')}`; };
/**
 * The line on the first screen (pure): { text, red, serious, go, count } from the last check (adminMoneyCheck; null when it has never
 * run). red: something to look at (a check found something or could not run); serious: one of SERIOUS found something. go: the page
 * the row opens: Bank and fixes when the bank statement is the only thing ("Bank and fixes: R1,344.30 to explain").
 */
export function moneyLine(c) {
  if (!c) return { text: 'Not run yet. It runs every night.', red: false, serious: false, go: 'nightcheck', count: 0 };
  const total = (c.checks || []).length, when = c.day ? ` (${fmtDate(c.day) || c.day})` : ''; // 2.56.1: "Mon, 21 Dec", never 2026-12-21
  const bad = (c.checks || []).filter((x) => x.status === 'fail'), count = Number(c.failed || 0) + Number(c.unchecked || 0);
  // 2.90.0: gap, the last statement's gap in rand, for the Money tab (only when that check found one).
  // The quick wins (26 Dec 2026): and which statement it is about (its last day, from the check's first line), so the Money tab names it.
  const st = bad.find((x) => x.id === 'statement'), to = st && (/^\d{4}-\d\d-\d\d to (\d{4}-\d\d-\d\d)/.exec(String((st.items || [])[0] || '')) || [])[1];
  const gap = st && Number.isFinite(Number(st.gap)) ? { gap: rands(st.gap), ...(to ? { gapTo: fmtDate(to) || to } : {}) } : {};
  if (c.failed || c.unchecked) {
    const serious = bad.some((x) => SERIOUS.includes(x.id));
    if (!c.unchecked && bad.length === 1 && bad[0].id === 'statement' && Number.isFinite(Number(bad[0].gap))) {
      return { text: `Bank and fixes: ${rands(bad[0].gap)} to explain${when}`, red: true, serious: false, go: 'bankgap', count, ...gap };
    }
    return { text: `Money check: ${count} ${count === 1 ? 'thing' : 'things'} to look at${when}`, red: true, serious, go: 'nightcheck', count, ...gap };
  }
  return { text: `All ${total} checks passed${when}.`, red: false, serious: false, go: 'nightcheck', count: 0 };
}

const CACHE_MS = 2 * 60e3;
/** The last check, kept for 2 minutes (the first screen draws often). Full admins only; null when it cannot be read. */
export async function loadMoneyCheck(force = false) {
  if (!full()) return null;
  if (!force && S.moneyCheck && Date.now() - S.moneyCheck.at < CACHE_MS) return S.moneyCheck.check;
  const r = await run('adminMoneyCheck', {}, false).catch(() => null);
  S.moneyCheck = { check: r ? r.check : null, at: Date.now(), failedToLoad: !r };
  return S.moneyCheck.check;
}

/**
 * The row on the first screen of To do (full admins), drawn from what loadMoneyCheck kept. 2.49.0: only when something is wrong.
 * 2.56.0: drawn like the other To do rows, with an amber count; the count is a small red badge only for the serious checks.
 */
export function moneyLineHtml() {
  if (!full() || !S.moneyCheck || S.moneyCheck.failedToLoad) return '';
  const l = moneyLine(S.moneyCheck.check);
  if (!l.red) return '';
  return `<button type="button" data-go="${l.go}" class="mcline"><span class="tic" aria-hidden="true">${beadIcon('bank')}</span><span class="tl">${esc(l.go === 'bankgap' ? 'Bank and fixes' : 'Money check')}<small>${esc(l.text.replace(/^(Money check|Bank and fixes): /, ''))}</small></span><span class="badge ${l.serious ? 'red' : 'amber'}"${l.serious ? ` aria-label="${l.count}, serious"` : ''}>${l.count}</span></button>`;
}

/** The page: every check that found something, with its numbers and what to do; the ones that passed in one card. */
export async function moneyCheckView() {
  view(`<section>${back()}<h1>Money check</h1>
    <p class="muted">Every night the app checks that its money records agree with each other: payments, credit, contributions, payouts, the ledger and the bank statement. It only reads. It shows record numbers, never names.</p>
    <div id="mc">${loading()}</div></section>`);
  S.cur = 'nightcheck';
  await Promise.all([loadMoneyCheck(true), loadSeenPending()]);
  paint();
  // 2.38.0: opened with "Run the money check now" (after a repair): run it once, as Run it now does.
  if (S.mcRunNow) { S.mcRunNow = false; const b = $('mc-run'); if (b) b.click(); }
}

/**
 * 2.72.3 (the owner: Claude's "seen in the bank" marks must not count until a person confirms them): the card of Claude's marks no
 * person has confirmed yet (pure). list: adminSeenPending's list (null: could not be read). Each with "Yes, seen in the bank" and
 * "Not seen" (any full admin; app.js sends them to seenDecide). Numbers only, never names.
 */
export function seenCardHtml(list) {
  if (!Array.isArray(list) || !list.length) return '';
  const row = (x) => `<p class="iline" data-seenrow="${esc(x.no)}"><b>${esc(x.no)} · ${esc(rands(Math.round(Number(x.amount) * 100)))}</b> <span class="muted">${esc(x.bp)} · paid ${esc(fmtDate(x.paidOn) || x.paidOn)}${x.status === 'to-check' ? ' · still waiting for a check' : ''} · Claude: on the statement ${esc(fmtDate(x.from) || x.from)} to ${esc(fmtDate(x.to) || x.to)}</span><br>
    <button class="link inl" type="button" data-seenyes="${esc(x.no)}">Yes, seen in the bank</button> <button class="link inl" type="button" data-seenno="${esc(x.no)}">Not seen</button></p>`;
  return `<div class="card" id="seenwait"><h2 style="margin-top:0">Claude saw these in the bank <small>${list.length}</small></h2>
    <p class="muted">Claude matched these payments to a bank statement. They do not count as seen in the bank, and not for paying a family, until a full admin finds each one on the statement and taps Yes. Not seen takes Claude's mark off.</p>
    ${list.slice(0, 100).map(row).join('')}${list.length > 100 ? `<p class="muted">The first 100 of ${list.length}.</p>` : ''}</div>`;
}
/** Claude's marks waiting for a person (full admins); null when they cannot be read. */
export async function loadSeenPending() {
  if (!full()) return null;
  const r = await run('adminSeenPending', {}, false).catch(() => null);
  S.seenPending = r ? r.list : null;
  return S.seenPending;
}
/** "Yes, seen in the bank" or "Not seen" on one of Claude's marks (this page and a payment's card in To do). true when saved. */
export async function seenDecide(no, seen) {
  try {
    await run('adminSeenDecide', { no, seen }, 'Saving…');
  } catch (e) { toast(e.message, 'err'); return false; }
  toast(seen ? `${no}: seen in the bank. It counts now.` : `${no}: Claude's mark is taken off.`);
  if (Array.isArray(S.seenPending)) S.seenPending = S.seenPending.filter((x) => x.no !== no);
  if (S.cur === 'nightcheck') paint();
  return true;
}

function paint() {
  const box = $('mc'); if (!box) return;
  if (S.moneyCheck && S.moneyCheck.failedToLoad) { box.innerHTML = '<p class="msg err">Could not load the money check. Try again in a moment.</p>'; return; }
  const c = S.moneyCheck && S.moneyCheck.check;
  const runBtn = '<button class="btn" type="button" id="mc-run">Run it now</button>';
  if (!c) { box.innerHTML = `<div class="card"><p>Not run yet. It runs every night after the hold check.</p>${runBtn}</div>${seenCardHtml(S.seenPending)}`; wire(); return; }
  const bad = c.checks.filter((x) => x.status === 'fail'), un = c.checks.filter((x) => x.status === 'unchecked'), ok = c.checks.filter((x) => x.status === 'ok');
  // 2.41.0: when a check found something, Fix the money shows it with the fixes for it.
  const fixBtn = bad.length ? '<button class="btn alt" type="button" data-go="fixmoney">Open the fixes</button>' : '';
  const head = `<div class="card"><p><b>${c.passed} of ${c.checks.length} checks passed.</b></p><p class="muted">Last run ${esc(fmtWhen(c.at))} by ${esc(c.by || 'the app')} · ${c.counts ? `${c.counts.payments} payments, ${c.counts.members} members, ${c.counts.entries} ledger entries` : ''}</p>${runBtn}${fixBtn}</div>`;
  const found = (x) => x.cases || x.items.map((text) => ({ text })); // a check saved before 2.49.0 has only the words
  // The quick wins (26 Dec 2026): a check that found something has the same title as on Checks on all records (fixtext.js CHECK_ROW), and
  // its one button lands on the thing (checkGo), above what it found.
  const title = (x) => (CHECK_ROW[x.id] || [x.title])[0];
  const card = (x) => `<div class="card"><h2 style="margin-top:0">${esc(title(x))}</h2>
    <p><span class="pill">${x.count} found</span>${x.note ? ` <span class="muted">${esc(newNames(x.note))}</span>` : ''}</p>
    ${goButton(checkGo(x.id, affected(found(x))))}${affectedHtml(affected(found(x)), Math.max(0, x.count - x.items.length))}${casesHtml(found(x))}${x.count > x.items.length ? `<p class="muted">The first ${x.items.length} of ${x.count}.</p>` : ''}
    <p class="muted"><b>What to do:</b> ${esc(WHAT_TO_DO[x.id] || 'Ask a developer.')}</p></div>`;
  const unCard = un.length ? `<div class="card"><h2 style="margin-top:0">Could not check</h2>${un.map((x) => `<p><b>${esc(x.title)}</b><br><span class="muted">${esc(newNames(x.note))}</span></p>`).join('')}<p class="muted">The other checks still ran. Run it again later; if it keeps happening, ask a developer.</p></div>` : '';
  const okCard = ok.length ? `<div class="card"><h2 style="margin-top:0">Passed</h2>${ok.map((x) => `<p>${icon('check')}${esc(x.title)}${x.note ? ` <span class="muted">${esc(newNames(x.note))}</span>` : ''}</p>`).join('')}</div>` : '';
  box.innerHTML = head + seenCardHtml(S.seenPending) + bad.map(card).join('') + unCard + okCard;
  wire();
}

function wire() {
  const b = $('mc-run'); if (!b) return;
  b.onclick = async () => {
    try {
      const r = await run('adminMoneyCheck', { run: true }, 'Checking…');
      if (r.again) toast(`It ran less than 5 minutes ago. Try again after ${new Date(r.again).toLocaleTimeString('en-ZA', { hour: '2-digit', minute: '2-digit' })}.`);
      S.moneyCheck = { check: r.check, at: Date.now() };
      paint();
    } catch (e) { toast(e.message, 'err'); }
  };
}

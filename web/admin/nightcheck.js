// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.31.0, the checks and controls release: the nightly money check (supabase/functions/api/lib/nightcheck.js) for full admins.
// One line on the first screen of To do (red when a check failed or could not run) opens this page: each check that failed, with
// the record numbers it found and what to do, and a button to run it now. It only shows numbers, never names; nothing is changed.
import { esc, fmtWhen } from './format.js';
import { S, $, full } from './state.js';
import { view, back, loading, run, toast } from './shell.js';
import { icon } from './ui.js';
import { casesHtml, affected, affectedHtml } from './casetext.js';

/** What an admin does about each check that failed: calm, plain steps. */
export const WHAT_TO_DO = {
  ledger: 'Open Money, Ledger: its check lists the same numbers. Entries are never changed; a developer puts a mistake right with a new entry.',
  credit: 'Fix the money, Credit: it finds credit used with no "Used for" line. Otherwise open the member (Find) and look at the credit history: a credit change (with a reason) puts it right.',
  calls: 'Open the member and the payment. If the payment was undone or never confirmed, the contribution is owed again. Ask a developer if it is not clear.',
  fee: 'Open the member: a joining fee marked paid should have a confirmed payment.',
  collected: 'Compare who paid the contribution (Money) with its confirmed payments. Ask a developer if the numbers do not add up.',
  // 2.55.13: a family paid more than its contribution collected now (usually a payment undone after the family was paid).
  paidOut: 'Open the support request and the contribution (Money): which payment was undone after the family was paid? The family keeps what they received. Tell the owner: the gap is covered by the fund or by members who still owe that contribution. Ask a developer before changing anything.',
  parts: 'A super admin: More, Super admin, Other tools, Part payments: type the member number and tap Check part payments. It counts them again from the confirmed payments and saves only after you look. A payment undone by hand: ask a developer.',
  // 2.41.0: money out (costs, bank charges, a bank fee on a payout) is booked from the statement in Fix the money.
  statement: 'Check that the last bank statement was saved whole. Save its money-out lines (Money, Bank statement check, Save the money-out lines), then book them in Fix the money, Money out. A payment to a family is in the ledger once it is marked paid.',
  bank: 'Look for these payments on the newest bank statement (the bank statement check). If one is not there, ask the member for the slip. Undo it only with a second admin (Fix the money, Bank lines, has Claude\'s suggestions).',
  twoOpen: 'Close the extra contribution, or ask a developer.',
  robotLines: 'Claude saved these bank lines as dealt with, with a reason from the list. Look at each on the bank statement and save it yourself if it is right.',
  boost: 'Open the support request (Help to finish) and the member\'s credit history. Gifts and money given back are only made by the app: ask a developer, and do not change credit by hand for it.',
  early: 'Open the member: Kept for Help to finish and the credit history. Early help is only kept, used and given back by the app: ask a developer, and do not change credit by hand for it.',
};

/**
 * The line on the first screen (pure): { text, red } from the last check (adminMoneyCheck; null when it has never run). Red when
 * a check found something or could not run.
 */
export function moneyLine(c) {
  if (!c) return { text: 'Not run yet. It runs every night.', red: false };
  const total = (c.checks || []).length, when = c.day ? ` (${c.day})` : '';
  if (c.failed || c.unchecked) {
    const parts = [c.failed ? `${c.failed} ${c.failed === 1 ? 'check' : 'checks'} found something` : '', c.unchecked ? `${c.unchecked} could not run` : ''].filter(Boolean);
    return { text: `${parts.join(', ')}${when}. Open to see the numbers.`, red: true };
  }
  return { text: `All ${total} checks passed${when}.`, red: false };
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

/** The row on the first screen of To do (full admins), drawn from what loadMoneyCheck kept. 2.49.0: only when something is wrong. */
export function moneyLineHtml() {
  if (!full() || !S.moneyCheck || S.moneyCheck.failedToLoad) return '';
  const l = moneyLine(S.moneyCheck.check);
  if (!l.red) return '';
  return `<button type="button" data-go="nightcheck" class="mcbad"><span class="tic" aria-hidden="true"><svg class="i"><use href="#i-check"/></svg></span><span class="tl">Money check<small>${esc(l.text)}</small></span><span class="badge">${Number(S.moneyCheck.check.failed || 0) + Number(S.moneyCheck.check.unchecked || 0)}</span></button>`;
}

/** The page: every check that found something, with its numbers and what to do; the ones that passed in one card. */
export async function moneyCheckView() {
  view(`<section>${back()}<h1>Money check</h1>
    <p class="muted">Every night the app checks that its money records agree with each other: payments, credit, contributions, payouts, the ledger and the bank statement. It only reads. It shows record numbers, never names.</p>
    <div id="mc">${loading()}</div></section>`);
  S.cur = 'nightcheck';
  await loadMoneyCheck(true);
  paint();
  // 2.38.0: opened with "Run the money check now" (after a repair): run it once, as Run it now does.
  if (S.mcRunNow) { S.mcRunNow = false; const b = $('mc-run'); if (b) b.click(); }
}

function paint() {
  const box = $('mc'); if (!box) return;
  if (S.moneyCheck && S.moneyCheck.failedToLoad) { box.innerHTML = '<p class="msg err">Could not load the money check. Try again in a moment.</p>'; return; }
  const c = S.moneyCheck && S.moneyCheck.check;
  const runBtn = '<button class="btn" type="button" id="mc-run">Run it now</button>';
  if (!c) { box.innerHTML = `<div class="card"><p>Not run yet. It runs every night after the hold check.</p>${runBtn}</div>`; wire(); return; }
  const bad = c.checks.filter((x) => x.status === 'fail'), un = c.checks.filter((x) => x.status === 'unchecked'), ok = c.checks.filter((x) => x.status === 'ok');
  // 2.41.0: when a check found something, Fix the money shows it with the fixes for it.
  const fixBtn = bad.length ? '<button class="btn alt" type="button" data-go="fixmoney">Fix the money</button>' : '';
  const head = `<div class="card"><p><b>${c.passed} of ${c.checks.length} checks passed.</b></p><p class="muted">Last run ${esc(fmtWhen(c.at))} by ${esc(c.by || 'the app')} · ${c.counts ? `${c.counts.payments} payments, ${c.counts.members} members, ${c.counts.entries} ledger entries` : ''}</p>${runBtn}${fixBtn}</div>`;
  const found = (x) => x.cases || x.items.map((text) => ({ text })); // a check saved before 2.49.0 has only the words
  const card = (x) => `<div class="card"><h2 style="margin-top:0">${esc(x.title)}</h2>
    <p><span class="pill">${x.count} found</span>${x.note ? ` <span class="muted">${esc(x.note)}</span>` : ''}</p>
    ${affectedHtml(affected(found(x)), Math.max(0, x.count - x.items.length))}${casesHtml(found(x))}${x.count > x.items.length ? `<p class="muted">The first ${x.items.length} of ${x.count}.</p>` : ''}
    <p class="muted"><b>What to do:</b> ${esc(WHAT_TO_DO[x.id] || 'Ask a developer.')}</p></div>`;
  const unCard = un.length ? `<div class="card"><h2 style="margin-top:0">Could not check</h2>${un.map((x) => `<p><b>${esc(x.title)}</b><br><span class="muted">${esc(x.note || '')}</span></p>`).join('')}<p class="muted">The other checks still ran. Run it again later; if it keeps happening, ask a developer.</p></div>` : '';
  const okCard = ok.length ? `<div class="card"><h2 style="margin-top:0">Passed</h2>${ok.map((x) => `<p>${icon('check')}${esc(x.title)}${x.note ? ` <span class="muted">${esc(x.note)}</span>` : ''}</p>`).join('')}</div>` : '';
  box.innerHTML = head + bad.map(card).join('') + unCard + okCard;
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

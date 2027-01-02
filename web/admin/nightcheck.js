// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.31.0, the checks and controls release: the nightly money check (supabase/functions/api/lib/nightcheck.js) for full admins.
// One calm line on the first screen of To do (2.56.0: an amber count, a small red one only for serious checks).
// 2.92.6, checks made simple (the owner, 26 Dec 2026): the Nightly check page is folded into Checks on all records (fixmoney.js), the one
// page for the checks: it has "Last run …, Run it now" in its head, the checks as a few lines (checklines.js) and the ones that passed as one
// line. The old 'nightcheck' name, To do's line and Money's row open it, at the failing line when there is one. Claude's "seen in the
// bank" marks are rows in Approvals. This file keeps the line, the read of the last check, Run it now and the seen decision.
import { esc } from './format.js';
import { S, full } from './state.js';
import { run, toast } from './shell.js';
import { beadIcon } from './beads.js';
import { moneyLine, withLiveSides, lateCheck } from './checklines.js';

// 2.92.6: SERIOUS and moneyLine (pure) are in checklines.js, with the lines they are drawn from (tested there).
export { SERIOUS, moneyLine } from './checklines.js';

const CACHE_MS = 2 * 60e3;
/** The last check, kept for 2 minutes (the first screen draws often). Full admins only; null when it cannot be read. */
export async function loadMoneyCheck(force = false) {
  if (!full()) return null;
  if (!force && S.moneyCheck && Date.now() - S.moneyCheck.at < CACHE_MS) return S.moneyCheck.check;
  const r = await run('adminMoneyCheck', {}, false).catch(() => null);
  S.moneyCheck = { check: r ? r.check : null, at: Date.now(), failedToLoad: !r };
  return S.moneyCheck.check;
}

/** 2.106.0 (WO-12b): how long the two sides are kept, on this phone as on the server (lib/banksides.js): 5 minutes. */
const SIDES_MS = 5 * 60e3;
/**
 * The two sides of the newest statement as they are now, or null: the page keeps what it just showed (noteSides), and a row that has none
 * asks the server once (one small read there while its own are under 5 minutes old). fresh: worked out now (Run it now was tapped). Full admins only.
 */
export async function loadBankSides(fresh = false) {
  if (!full() || (!fresh && bankSides())) return bankSides();
  const r = await run('adminBankSides', fresh ? { fresh: true } : {}, false).catch(() => null);
  if (r && r.sides) noteSides(r.sides);
  return bankSides();
}
/** What is kept now (no read). */
export const bankSides = () => (S.bankSides && Date.now() < S.bankSides.until ? S.bankSides : null);
/** Keep them: from the server's answer (age: how old they are already), or from Bank and app when it shows its newest statement. */
export const noteSides = (s) => { S.bankSides = { ...s, until: Date.now() + SIDES_MS - (Number(s.age) || 0) }; };
/** The last check as it is shown: with the statement's sides of now when they are known. */
export const shownCheck = (check) => withLiveSides(check, bankSides());

/**
 * The row on the first screen of To do (full admins), drawn from what loadMoneyCheck kept. 2.49.0: only when something is wrong.
 * 2.56.0: drawn like the other To do rows, with an amber count; the count is a small red badge only for the serious checks.
 * 2.92.6: one name, "Checks", and it opens Checks on all records at the failing line.
 */
export function moneyLineHtml() {
  if (!full() || !S.moneyCheck || S.moneyCheck.failedToLoad) return '';
  // 2.127.0: a check that stopped running says nothing by itself, so an old one is a red row of its own, like the backup's.
  const late = lateCheck(S.moneyCheck.check), old = late ? `<button type="button" data-go="fixmoney" class="mcline"><span class="tic" aria-hidden="true">${beadIcon('bank')}</span><span class="tl">Nightly check<small>${esc(late)}. Tap Run it now, and tell the owner.</small></span><span class="badge red" aria-label="late">!</span></button>` : '';
  const l = moneyLine(shownCheck(S.moneyCheck.check));
  if (!l.red) return old;
  return `${old}<button type="button" data-go="${l.go}"${l.tab ? ` data-tab="${esc(l.tab)}"` : ''} class="mcline"><span class="tic" aria-hidden="true">${beadIcon('bank')}</span><span class="tl">Checks<small>${esc(l.text)}</small></span><span class="badge ${l.serious ? 'red' : 'amber'}"${l.serious ? ` aria-label="${l.count}, serious"` : ''}>${l.count}</span></button>`;
}

/**
 * 2.92.6 (was the Nightly check page's Run it now): run the check now, at most every 5 minutes (the server says when it can run again).
 * true when a new check was saved.
 */
export async function runMoneyCheckNow() {
  try {
    const r = await run('adminMoneyCheck', { run: true }, 'Checking…');
    if (r.again) toast(`It ran less than 5 minutes ago. Try again after ${new Date(r.again).toLocaleTimeString('en-ZA', { hour: '2-digit', minute: '2-digit' })}.`, 'hint');
    S.moneyCheck = { check: r.check, at: Date.now() };
    if (!r.again) await loadBankSides(true);
    return !r.again;
  } catch (e) { toast(e); return false; }
}

/**
 * "Yes, seen in the bank" or "Not seen" on one of Claude's marks (its row in Approvals, and a payment's card in To do). 2.92.6: on a
 * confirmed payment Yes is two steps (step 'accept', then 'confirm' by a different full admin; the server checks who). The step taken
 * ('accepted', 'confirmed' or 'no'), or '' when nothing was saved.
 */
export async function seenDecide(no, seen, step) {
  let r;
  try {
    r = await run('adminSeenDecide', { no, seen, ...(step ? { step } : {}) }, 'Saving…');
  } catch (e) { toast(e); return ''; }
  const did = !seen ? 'no' : r && r.step === 'accepted' ? 'accepted' : 'confirmed';
  toast(did === 'accepted' ? `${no} accepted. A different full admin confirms it; until then it does not count.` : did === 'confirmed' ? `${no} seen in the bank. It counts now.` : `${no}: Claude's mark is taken off.`, did === 'accepted' ? 'sent' : 'done');
  seenDone(no);
  return did;
}
/** Approvals' row stays, marked Done (approvals.js); To do's count leaves it out. */
function seenDone(no) {
  const row = S.waitMoney && Array.isArray(S.waitMoney.seen) ? S.waitMoney.seen.find((x) => x.no === no) : null;
  if (row) row.done = true;
}
/**
 * 2.93.3: Yes on several of Claude's marks in one call (Approvals' bar and "Accept all"; step 'accept' or 'confirm', never both). keys:
 * 'seen:P-…', at most apbatch.js SEEN_MANY. The answer in the inbox's shape: { results: [{ key, ok, error?, harmless? }] }. Throws when the
 * call failed (apbatch.js sendInBatches stops there and says so).
 */
export async function seenMany(step, keys, text) {
  const r = await run('adminSeenDecide', { nos: keys.map((k) => k.replace(/^seen:/, '')), seen: true, step }, text);
  const results = ((r && r.results) || []).map(({ no, ...x }) => ({ ...x, key: `seen:${no}` }));
  results.filter((x) => x.ok).forEach((x) => seenDone(x.key.replace(/^seen:/, '')));
  return { results };
}

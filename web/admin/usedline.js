// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.38.0: Repair tools > Advanced (super admins): "Credit used for a contribution, missing from the history", a one-time repair
// (supabase/functions/api/lib/usedline.js and adminusedline.js). Check first (nothing is saved): who would be fixed (member,
// contribution, amount, the date the line gets) and who is not and why. Then Why and Send for approval: a different full admin
// approves it in More > Other tasks > Needs a second admin. Only BP and contribution numbers are shown, never names.
import { esc, fmtDate, R } from './format.js';
import { S, $ } from './state.js';
import { toast, twoStep, run, sentToSecond } from './shell.js';

export const TITLE = 'Credit used for a contribution, missing from the history';

/** The part of the Advanced fold (super admins only; the server checks again). */
export const usedLineHtml = () => `<h2 style="margin-top:24px">${esc(TITLE)}</h2>
  <p>Once, after the money check found it: when credit paid a contribution early on (for example L-0001), the credit went down but no "Used for L-…" line was written in the credit history. This adds that one line for each member who meets every rule. Nobody's credit, contributions, payments or ledger change. Check first (nothing is saved). A different full admin approves it in More, Other tasks, Needs a second admin. Super admins only.</p>
  <button class="btn alt" type="button" id="t-uc">Check missing "Used for" lines</button><div id="t-ur"></div>`;

const dated = (f) => `dated ${fmtDate(f.at)} (${f.dated === 'credit' ? 'when the credit paid it' : 'when the contribution opened'})`;
/** "Run the money check now" (app.js data-mcnow: opens the Money check page and runs it). */
export const runCheckBtn = () => '<button class="btn" type="button" data-mcnow="1">Run the money check now</button>';

/** What the check found, in lines (pure: tested). r: adminUsedLineRepair's answer with dryRun. */
export function usedLineText(r) {
  const fix = r.fix || [], no = r.refuse || [];
  return {
    fix: fix.map((f) => `${f.bp} · ${f.id} · ${R(f.amount)} · ${dated(f)}`),
    refuse: no.map((x) => `${x.bp}${x.id ? ' · ' + x.id : ''}: ${x.why}`),
    head: fix.length ? `${fix.length} ${fix.length === 1 ? 'member' : 'members'} to fix: one "Used for" line each. Their credit does not change.` : 'Nothing to fix: no member meets every rule.',
    later: r.later ? `${r.later} more after these are approved: check again then.` : '',
  };
}

function paint(r) {
  const x = usedLineText(r);
  const list = (items) => `<ul class="mclist">${items.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>`;
  const ask = (r.fix || []).length && !r.waiting
    ? `<label for="t-uw">Why (kept in the log)</label><input id="t-uw" placeholder="Money check of ${esc(new Date().toISOString().slice(0, 10))}: credit used, no line" autocomplete="off"><button class="btn" type="button" id="t-us">Send for approval</button>` : '';
  $('t-ur').innerHTML = `<div class="card"><p><b>${esc(x.head)}</b></p>${x.fix.length ? list(x.fix) : ''}${x.later ? `<p class="muted">${esc(x.later)}</p>` : ''}
    ${x.refuse.length ? `<h3>Not fixed, check by hand (${x.refuse.length})</h3>${list(x.refuse)}` : ''}
    ${r.waiting ? `<p class="msg">Already waiting for a second admin (${esc(r.waiting)}): More, Other tasks, Needs a second admin.</p>` : ''}
    ${ask}${!(r.fix || []).length ? runCheckBtn() : ''}</div>`;
  const b = $('t-us');
  if (b) b.onclick = () => {
    const why = $('t-uw').value.trim();
    if (why.length < 3) return toast('Say why (it is kept in the log).');
    twoStep(b, () => run('adminUsedLineRepair', { reason: why }, 'Sending…').then((s) => {
      sentToSecond(s);
      $('t-ur').innerHTML = `<div class="card"><p class="msg ok">Sent to a second admin (${esc(s.no || '')}). Nothing has changed yet.</p><p class="muted">When a different full admin has approved it, tap Check again: it should find nothing to fix. Then run the money check.</p></div>`;
    }, (e) => toast(e.message, 'err')));
  };
}

/** Wire the Check button (after the page is drawn). */
export function wireUsedLine() {
  const b = $('t-uc'); if (!b || !S.me) return;
  b.onclick = () => run('adminUsedLineRepair', { dryRun: true }, 'Checking…').then(paint, (e) => toast(e.message, 'err'));
}

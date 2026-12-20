// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.39.1: Repair tools > Advanced (super admins): "Support holds after a restore, checked again", a one-time repair
// (supabase/functions/api/lib/holdchain.js and adminholdchain.js). Check first (nothing is saved): each hold it would change (member,
// contribution, from when, void or put back, and why) and the later holds it leaves and why. Then Why and Send for approval: a
// different full admin approves it in More > Other tasks > Needs a second admin. Only BP, contribution and payment numbers are
// shown, never names. Only format.js is imported, so the words can be tested; pictures.js passes the page tools to wireHoldChain.
import { esc, fmtWhen } from './format.js';

export const TITLE = 'Support holds after a restore, checked again';

/** The part of the Advanced fold (super admins only; the server checks again). */
export const holdChainHtml = () => `<h2 style="margin-top:24px">${esc(TITLE)}</h2>
  <p>Once, for members whose payment was restored before 2.39.1: the restore put right only the holds that payment's own money paid. This checks every later hold again with all of the member's payments. A hold the member had paid for when it began becomes void (paid in time); a hold the restore made void while the member was still a contribution short is put back. Nobody's money, credit or contributions change. Check first (nothing is saved). A different full admin approves it in More, Other tasks, Needs a second admin. Super admins only.</p>
  <button class="btn alt" type="button" id="t-hx">Check holds after a restore</button><div id="t-hxr"></div>`;

/** What the check found, in lines (pure: tested). r: adminHoldChainRepair's answer with dryRun. */
export function holdChainText(r) {
  const fix = r.fix || [];
  const n = fix.reduce((t, f) => t + (f.changes || []).length, 0);
  const ids = (c) => [c.callId, ...(c.also || [])].join(' and ');
  return {
    fix: fix.flatMap((f) => (f.changes || []).map((c) => `${f.bp} · ${ids(c)} · on hold from ${fmtWhen(c.since)}: ${c.how === 'void' ? 'void (paid in time)' : `put back, ends ${fmtWhen(c.until)}`}`
      + ` (was ${c.was && c.was.void ? 'void' : c.was && c.was.until ? `until ${fmtWhen(c.was.until)}` : 'on'}). Why: ${c.why}. Restored payment: ${f.from}`)),
    keep: (r.keep || []).map((k) => `${k.bp} · ${ids(k)} · on hold from ${fmtWhen(k.since)}: ${k.why}`),
    refuse: (r.refuse || []).map((x) => `${x.bp}: ${x.why}`),
    head: n ? `${n} ${n === 1 ? 'hold' : 'holds'} to change, for ${fix.length} ${fix.length === 1 ? 'member' : 'members'}. No money or credit changes.` : 'Nothing to change: every hold after a restore is already right.',
    later: r.later ? `${r.later} more members after these are approved: check again then.` : '',
  };
}

function paint(r, { $, toast, twoStep, run, sentToSecond }) {
  const x = holdChainText(r);
  const list = (items) => `<ul class="mclist">${items.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>`;
  const ask = (r.fix || []).length && !r.waiting
    ? `<label for="t-hxw">Why (kept in the log)</label><input id="t-hxw" placeholder="Holds after the restore of ${esc((r.fix[0] || {}).from || 'P-…')}" autocomplete="off"><button class="btn" type="button" id="t-hxs">Send for approval</button>` : '';
  $('t-hxr').innerHTML = `<div class="card"><p><b>${esc(x.head)}</b></p>${x.fix.length ? list(x.fix) : ''}${x.later ? `<p class="muted">${esc(x.later)}</p>` : ''}
    ${x.keep.length ? `<h3>Later holds left as they are (${x.keep.length})</h3>${list(x.keep)}` : ''}
    ${x.refuse.length ? `<h3>Not changed, check by hand (${x.refuse.length})</h3>${list(x.refuse)}` : ''}
    ${r.waiting ? `<p class="msg">Already waiting for a second admin (${esc(r.waiting)}): More, Other tasks, Needs a second admin.</p>` : ''}${ask}</div>`;
  const b = $('t-hxs');
  if (b) b.onclick = () => {
    const why = $('t-hxw').value.trim();
    if (why.length < 3) return toast('Say why (it is kept in the log).');
    twoStep(b, () => run('adminHoldChainRepair', { reason: why }, 'Sending…').then((s) => {
      sentToSecond(s);
      $('t-hxr').innerHTML = `<div class="card"><p class="msg ok">Sent to a second admin (${esc(s.no || '')}). Nothing has changed yet.</p><p class="muted">When a different full admin has approved it, tap Check again: it should find nothing to change.</p></div>`;
    }, (e) => toast(e.message, 'err')));
  };
}

/** Wire the Check button (after the page is drawn). page: { S, $, toast, twoStep, run, sentToSecond } from pictures.js. */
export function wireHoldChain(page) {
  const b = page.$('t-hx'); if (!b || !page.S.me) return;
  b.onclick = () => page.run('adminHoldChainRepair', { dryRun: true }, 'Checking…').then((r) => paint(r, page), (e) => page.toast(e.message, 'err'));
}

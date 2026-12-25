// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.26.0: "This week" (More > Super admin > This week, full admins): the summary of the last 7 days, worked out by the server when
// the page opens (adminThisWeek), and each admin's work over 7 and 30 days. "Copy" copies the summary: counts and contribution
// numbers only, never a member's name.
// 2.32.0: one page with Insights. The summary and its Share and Copy buttons come first; then money in and the
// admins' work (2.47.0: open contributions and boost planning are only on Money); then, for the owner, one "More numbers" fold (more.js), read only when it is opened (the server gives those
// numbers to the owner only). The old names week, errors, usage and thisweek all open this page (adminnav.js moved()).
// 2.84.2: "Claude this month" (full admins only; the server serves it to them alone): flags raised and dismissed, suggestions sent and
// taken up, proposals (claudeflags.js monthHtml).
import { esc, R } from './format.js';
import { S, $, full } from './state.js';
import { view, backMore, loading, run, toast, shareWa } from './shell.js';
import { moreNumbersHtml } from './more.js';
import { monthHtml, monthChoices } from './claudeflags.js';

const hrs = (h) => (h == null ? '' : h >= 48 ? `${Math.floor(h / 24)} days` : `${h} ${h === 1 ? 'hour' : 'hours'}`);
const mins = (m) => (m == null ? '–' : m >= 120 ? `${Math.round(m / 60)} h` : `${m} min`);
const dayName = (d) => { const x = new Date(d + 'T12:00:00'); return `${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][x.getDay()]} ${x.getDate()}`; };

/**
 * 2.82.0: payments withdrawn this week by the admin who recorded them (withdraw.js), so the other admins see who, when and why. The
 * member never saw them and nothing counted them.
 */
export function withdrawnHtml(list) {
  if (!(list || []).length) return '';
  return `<details class="card fold" id="wk-wd"><summary><h2>Recordings withdrawn: ${list.length}</h2></summary><p class="muted">Payments an admin recorded and then withdrew before anyone checked them. Nothing was counted, and the member does not see them.</p>
    ${list.map((x) => `<div class="urow"><span><b>${esc(x.no)}</b> · ${esc(x.bp)} · ${R(x.amount)}<br><span class="muted">Withdrawn by ${esc(x.by)}: ${esc(x.why)}</span></span></div>`).join('')}</details>`;
}
export async function weekView() {
  view(`<section>${backMore()}<h1>This week</h1><div id="wk">${loading()}</div></section>`);
  S.cur = 'week';
  let w;
  try { w = await run('adminThisWeek', {}, false); } catch (e) { $('wk').innerHTML = `<p class="msg err">${esc(e.message)}</p>`; return; }
  const box = $('wk'); if (!box) return;
  const top = Math.max(1, ...w.days.map((d) => d.amount));
  box.innerHTML = `<div class="card"><pre class="week">${esc(w.text)}</pre>
      <a class="btn wa" id="wk-wa" href="${esc(shareWa(w.text))}" target="_blank" rel="noopener">Share on WhatsApp</a><button class="btn alt" type="button" id="wk-copy">Copy</button></div>
    <details class="card fold"><summary><h2>Money in: ${R(w.moneyIn)}</h2></summary><p class="muted">${w.moneyN} ${w.moneyN === 1 ? 'payment' : 'payments'} confirmed in the last 7 days.</p>
      ${w.days.map((d) => `<div class="urow"><span>${esc(dayName(d.day))}<br><span class="muted">${d.n} ${d.n === 1 ? 'payment' : 'payments'}</span></span><span><span class="bar" style="display:inline-block;height:10px;width:${Math.round((d.amount / top) * 90)}px;background:currentColor;opacity:.35;border-radius:4px;margin-right:6px"></span>${R(d.amount)}</span></div>`).join('')}</details>
    <details class="card fold"><summary><h2>Holds and warnings</h2></summary>${[['On hold now', String(w.onHold)], ['New holds this week', String(w.newHolds)], ['Payments waiting', `${w.waiting.n}${w.waiting.n && w.waiting.oldestHours != null ? ` (oldest ${hrs(w.waiting.oldestHours)})` : ''}`], ["Claude's warnings", `${w.flags.opened} new, ${w.flags.closed} looked at`], ['Reminders sent', String(w.reminders)], ...(w.proposals ? [["Claude's proposals", `${w.proposals.made} made, ${w.proposals.confirmed} confirmed (${R(w.proposals.amount)}), ${w.proposals.rejected} turned down, ${w.proposals.putBack} put back`]] : []), ...(w.bankTools && (w.bankTools.copies || w.bankTools.ties || w.bankTools.methods || w.bankTools.moves) ? [['Bank-line tools', `${w.bankTools.copies} copies removed, ${w.bankTools.ties} lines tied to money added by hand, ${w.bankTools.methods} methods set${w.bankTools.moves ? `, ${w.bankTools.moves} moved to their own line` : ''}`]] : []), ...(w.overrides ? [['Confirmed by a super admin as second admin (held responsible)', String(w.overrides)]] : [])].map(([k, v]) => `<div class="urow"><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('')}</details>
    ${withdrawnHtml(w.withdrawn)}
    ${full() ? `<details class="card fold" id="wk-cm"><summary><h2>Claude this month</h2></summary><p class="muted">Flags Claude left and admins dismissed, suggestions sent and taken up, and proposals. Counts and rands only.</p>
      <label for="wk-cmm">Month</label><select id="wk-cmm">${monthChoices().map((m) => `<option value="${m}">${m}</option>`).join('')}</select><div id="wk-cmn"></div></details>` : ''}
    <details class="card fold"><summary><h2>Admins' work</h2></summary><p class="muted">Payments decided, the middle time from sent to decided, take-overs and reminders sent. Last 7 days, and in brackets the last 30.</p>
    ${w.admins.length ? w.admins.map((a) => `<div class="urow"><span><b>${esc(a.name)}</b><br><span class="muted">${a.d7.decided} decided (${a.d30.decided}) · ${mins(a.d7.medianMinutes)} (${mins(a.d30.medianMinutes)}) · ${a.d7.takeovers} take-overs (${a.d30.takeovers}) · ${a.d7.reminders} reminders (${a.d30.reminders})</span></span></div>`).join('') : '<p class="muted">Nothing decided yet.</p>'}</details>
    ${S.me && S.me.owner ? '<details class="acc grp" id="wk-more"><summary><span>More numbers</span></summary><div id="wk-mn"></div></details>' : ''}`;
  $('wk-copy').onclick = async () => {
    try { await navigator.clipboard.writeText(w.text); toast('Copied. Paste it in WhatsApp.'); } catch (e) { toast('Could not copy: use Share on WhatsApp.', 'err'); }
  };
  // 2.84.2: Claude's month in numbers (adminClaudeFlags op month), read only when the fold is opened or the month changes.
  const cm = $('wk-cm'), cmm = $('wk-cmm');
  const month = () => { const n = $('wk-cmn'); if (!n) return; n.innerHTML = loading();
    run('adminClaudeFlags', { op: 'month', month: cmm.value }, false).then((r) => { n.innerHTML = monthHtml(r); }, (e) => { n.innerHTML = `<p class="msg err">${esc(e.message)}</p>`; }); };
  if (cm) { cm.addEventListener('toggle', () => { if (cm.open && !cm.dataset.got) { cm.dataset.got = '1'; month(); } }); cmm.onchange = month; }
  const more = $('wk-more');
  if (more) more.addEventListener('toggle', () => {
    const mn = $('wk-mn'); if (!more.open || !mn || mn.dataset.got) return;
    mn.dataset.got = '1'; mn.innerHTML = loading();
    moreNumbersHtml().then((h) => { mn.innerHTML = h; }, (e) => { mn.dataset.got = ''; mn.innerHTML = `<p class="msg err">${esc(e.message || 'Could not load the numbers. Please try again.')}</p>`; });
  });
}

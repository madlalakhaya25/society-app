// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.26.0: "This week" (More > Super admin > This week, full admins): the summary of the last 7 days, worked out by the server when
// the page opens (adminThisWeek), and each admin's work over 7 and 30 days. "Copy" copies the summary: counts and contribution
// numbers only, never a member's name.
// 2.32.0: one page with Insights. The summary and its Share and Copy buttons come first; then money in, open contributions and the
// admins' work; then, for the owner, one "More numbers" fold (more.js), read only when it is opened (the server gives those
// numbers to the owner only). The old names week, errors, usage and thisweek all open this page (adminnav.js moved()).
import { esc, R } from './format.js';
import { S, $ } from './state.js';
import { view, backMore, loading, run, toast, shareWa } from './shell.js';
import { moreNumbersHtml } from './more.js';

const hrs = (h) => (h == null ? '' : h >= 48 ? `${Math.floor(h / 24)} days` : `${h} ${h === 1 ? 'hour' : 'hours'}`);
const mins = (m) => (m == null ? '–' : m >= 120 ? `${Math.round(m / 60)} h` : `${m} min`);
const dayName = (d) => { const x = new Date(d + 'T12:00:00'); return `${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][x.getDay()]} ${x.getDate()}`; };

export async function weekView() {
  view(`<section>${backMore()}<h1>This week</h1><div id="wk">${loading()}</div></section>`);
  S.cur = 'week';
  let w;
  try { w = await run('adminThisWeek', {}, false); } catch (e) { $('wk').innerHTML = `<p class="msg err">${esc(e.message)}</p>`; return; }
  const box = $('wk'); if (!box) return;
  const top = Math.max(1, ...w.days.map((d) => d.amount));
  box.innerHTML = `<div class="card"><pre class="week">${esc(w.text)}</pre>
      <a class="btn wa" id="wk-wa" href="${esc(shareWa(w.text))}" target="_blank" rel="noopener">Share on WhatsApp</a><button class="btn alt" type="button" id="wk-copy">Copy</button></div>
    <div class="card"><h2 style="margin-top:0">Money in: ${R(w.moneyIn)}</h2><p class="muted">${w.moneyN} ${w.moneyN === 1 ? 'payment' : 'payments'} confirmed in the last 7 days.</p>
      ${w.days.map((d) => `<div class="urow"><span>${esc(dayName(d.day))}<br><span class="muted">${d.n} ${d.n === 1 ? 'payment' : 'payments'}</span></span><span><span class="bar" style="display:inline-block;height:10px;width:${Math.round((d.amount / top) * 90)}px;background:currentColor;opacity:.35;border-radius:4px;margin-right:6px"></span>${R(d.amount)}</span></div>`).join('')}</div>
    <h2 class="sec">Open contributions</h2><div class="card">${w.deaths.length ? w.deaths.map((d) => `<div class="urow"><span><b>${esc(d.id)}</b> · ${R(d.collected)} of ${R(d.limit)}<br><span class="muted">${d.paidBy} paid${d.short ? ` · ${R(d.short)} short` : ''}${d.daysLeft != null ? ` · ${d.daysLeft ? `${d.daysLeft} ${d.daysLeft === 1 ? 'day' : 'days'} left` : 'due today'}` : ''}</span></span></div>`).join('') : '<p class="muted">None open.</p>'}</div>
    <h2 class="sec">Boost planning</h2><div class="card">
      <p class="muted">Admin-only estimate. Uses the app's fully active count (including members on hold) and assumes everyone participates equally. Not a payment request; any advance or credit feature needs member approval and separate accounting.</p>
      <div class="urow"><span>Fully active members</span><b>${w.fullyActive}</b></div>
      ${w.deaths.length ? w.deaths.map((d) => `<div class="urow"><span><b>${esc(d.id)}</b><br><span class="muted">Gap to R${R(d.limit)}</span></span><span>${R(d.short)}<br><span class="muted">${d.equalShare == null ? 'No equal share' : `${R(d.equalShare)} each`}</span></span></div>`).join('') : '<p class="muted">No open contributions to estimate.</p>'}
    </div>
    <div class="card">${[['On hold now', String(w.onHold)], ['New holds this week', String(w.newHolds)], ['Payments waiting', `${w.waiting.n}${w.waiting.n && w.waiting.oldestHours != null ? ` (oldest ${hrs(w.waiting.oldestHours)})` : ''}`], ["Claude's warnings", `${w.flags.opened} new, ${w.flags.closed} looked at`], ['Reminders sent', String(w.reminders)]].map(([k, v]) => `<div class="urow"><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('')}</div>
    <h2 class="sec">Admins' work</h2><p class="muted">Payments decided, the middle time from sent to decided, take-overs and reminders sent. Last 7 days, and in brackets the last 30.</p>
    <div class="card">${w.admins.length ? w.admins.map((a) => `<div class="urow"><span><b>${esc(a.name)}</b><br><span class="muted">${a.d7.decided} decided (${a.d30.decided}) · ${mins(a.d7.medianMinutes)} (${mins(a.d30.medianMinutes)}) · ${a.d7.takeovers} take-overs (${a.d30.takeovers}) · ${a.d7.reminders} reminders (${a.d30.reminders})</span></span></div>`).join('') : '<p class="muted">Nothing decided yet.</p>'}</div>
    ${S.me && S.me.owner ? '<details class="acc grp" id="wk-more"><summary><span>More numbers</span></summary><div id="wk-mn"></div></details>' : ''}`;
  $('wk-copy').onclick = async () => {
    try { await navigator.clipboard.writeText(w.text); toast('Copied. Paste it in WhatsApp.'); } catch (e) { toast('Could not copy: use Share on WhatsApp.', 'err'); }
  };
  const more = $('wk-more');
  if (more) more.addEventListener('toggle', () => {
    const mn = $('wk-mn'); if (!more.open || !mn || mn.dataset.got) return;
    mn.dataset.got = '1'; mn.innerHTML = loading();
    moreNumbersHtml().then((h) => { mn.innerHTML = h; }, (e) => { mn.dataset.got = ''; mn.innerHTML = `<p class="msg err">${esc(e.message || 'Could not load the numbers. Please try again.')}</p>`; });
  });
}

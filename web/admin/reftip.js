// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.70.0: Money > Reference reminders (full admins; the server's adminreftip.js and reftip.js). Members whose bank payments of the
// last 3 months came in without their BP number as the reference, with counts and a WhatsApp reminder each (or one after another),
// and how many bank lines carry a BP number this month and last month. Only what admins already see: BP number, name, cellphone.
// Never the words of a bank line. The words of the rows, the share line and the message are in remindmsg.js (tested there).
import { esc, wa } from './format.js';
import { S, $ } from './state.js';
import { view, backMoney, run, empty, readFailed } from './shell.js';
import { remindQueue } from './members.js';
import { refMsg, shareLine, shareCount, rowLine } from './remindmsg.js';

/** The page. */
export async function refTipView() {
  view(`<section>${backMoney()}<h1>Reference reminders</h1><p class="muted">Loading…</p></section>`);
  S.cur = 'reftip';
  let r;
  try { r = await run('adminRefTips', {}, false); } catch (e) {
    view(`<section>${backMoney()}<h1>Reference reminders</h1><div id="rt-out"></div></section>`);
    S.cur = 'reftip'; readFailed(document.getElementById('rt-out'), e, refTipView, { sure: true }); return;
  }
  const rows = r.rows || [], due = rows.filter((x) => !x.lastHad && wa(x.c, ''));
  const row = (x) => `<div class="urow"><button class="item" type="button" data-bp="${esc(x.bp)}"><span class="nm">${esc(x.n)} ${esc(x.s)}</span><span class="sub">${esc(x.bp)} · ${esc(rowLine(x))}</span></button>${wa(x.c, '') ? `<a class="mini" href="${esc(wa(x.c, refMsg(S.soc, x)))}" target="_blank" rel="noopener">WhatsApp</a>` : ''}</div>`;
  view(`<section>${backMoney()}<h1>Reference reminders</h1>
    <div class="card"><p style="margin:0"><b>${esc(shareLine(r.share))}</b></p><p class="muted" style="margin:6px 0 0">${esc(shareCount(r.share))}</p></div>
    <p class="muted">Members whose bank payments of the last 3 months came in without their BP number as the reference. With it, the app finds the payment in the bank by itself. Cash, a buddy's payment and one bank line for several members are left out.</p>
    ${due.length ? `<button class="btn" type="button" id="rt-all">${due.length === 1 ? 'Remind them on WhatsApp' : `Remind ${due.length} members one after another`}</button><p class="muted">Members whose last payment already had it are left out of this.</p>` : ''}
    <div id="rt-list">${rows.length ? `<p class="muted">${rows.length} member${rows.length === 1 ? '' : 's'}</p><div class="card aplist">${rows.map(row).join('')}</div>` : empty('Every bank payment of the last 3 months had the BP number.')}</div></section>`);
  S.cur = 'reftip';
  if ($('rt-all')) $('rt-all').onclick = () => remindQueue(due, (e) => refMsg(S.soc, e));
}

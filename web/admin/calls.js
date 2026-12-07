// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Contributions: the open call on Home, who has contributed, money paid ahead, today, reports, the log, admins.
import { db, collection, query, where, orderBy, limit, getDocs } from './backend.js';
import { esc, fmtDate, fmtWhen, R, wa, sc } from './format.js';
import { $, sp, S, full } from './state.js';
import { kv, shareWa, afterMsg, callRemindMsg, groupMsg, busy, roster, toast, run, view, back, backMore, empty, twoStep } from './shell.js';
import { ring, mLabel, barsSvg } from './todo.js';
import { approvers } from './todoitems.js';
import { remindQueue, downloadCsv, ROSTER_HEAD, rosterRows } from './members.js';

/* ---------- the contribution that is open now, in one line on Home ---------- */
export async function curCallLine() {
  const box = $('curcall'); if (!box) return;
  let open = [];
  try { open = (await getDocs(query(collection(db, sp() + '/calls'), where('open', '==', true)))).docs.map((d) => d.data()); } catch (e) { return; }
  if (!$('curcall')) return;
  // Home shows only the contributions still running: once the due date has passed (or the family is paid and it is past due),
  // it is left to Contributions, where the members who still owe it are followed up.
  const ms = (t) => (t && t.toMillis ? t.toMillis() : t ? new Date(t).getTime() : 0);
  open = open.filter((c) => !(ms(c.due) > 0 && ms(c.due) < Date.now()));
  if (!open.length) return;
  let fig = {};
  try { fig = (await roster('calls', { ids: open.map((c) => c.id) })).calls; } catch (e) { return; }
  if (!$('curcall')) return;
  box.innerHTML = open.map((c) => {
    const f = fig[c.id] || { liable: 0, done: 0, oweN: 0 }, owe = f.oweN, done = f.done;
    const pct = f.liable ? Math.round(100 * done / f.liable) : 0;
    return `<div class="card curcall"><span class="cch">${esc(c.id)} · for the late ${esc(c.person)}</span>
      <span class="ccn"><b>${done} of ${f.liable}</b> members have contributed · <b>${owe}</b> still to pay</span><span class="bar"><i style="width:${pct}%"></i></span>
      <button type="button" class="btn alt" data-go="calls">See who has paid</button></div>`;
  }).join('');
}

/* ---------- contributions: who has contributed, money paid ahead, today ---------- */
export const plural = (n, one, many) => `${n} ${n === 1 ? one : (many || one + 's')}`;
const cline = (mark, text, amount, note) => `<div class="cl"><span class="ci" aria-hidden="true">${mark}</span><span class="ct">${text}${note ? `<small>${note}</small>` : ''}</span><b>${amount}</b></div>`;
export const person = (h, extra) => `<div class="urow"><button class="item" type="button" data-bp="${esc(h.bp)}"><span class="nm">${esc(h.bp)} · ${esc(h.name)}</span><span class="muted">${extra}</span></button></div>`;

/** One contribution: who owes it, who has contributed (paid themselves or from money paid ahead) and who still has to pay. */
function callCard(c, x, owe, liableN) {
  const paidSelf = x ? x.paidLiable : liableN - owe.length, fromAhead = x ? x.creditLiable : 0, still = owe.length;
  const done = paidSelf + fromAhead, total = x ? x.liable : liableN;
  const pct = total ? Math.round(100 * done / total) : 0;
  return `<details class="card fold" ${c.open ? 'open' : ''}><summary><h2>${esc(c.id)} · ${esc(c.person)} <span class="chip ${c.open ? 'warn' : 'ok'}">${c.open ? 'Open' : 'Closed'}</span></h2></summary>
      <div class="ring-row">${ring(pct)}<div><div class="big">${done} <small>of ${total} members have contributed</small></div><div class="muted">${R(done * c.amount)} of ${R(total * c.amount)}${c.open && c.due ? ` · due ${esc(fmtWhen(c.due))}` : ''}</div></div></div>
      <div class="clist">
        ${cline('✓', `${plural(paidSelf, 'member')} paid themselves`, R(paidSelf * c.amount))}
        ${x ? cline('✓', `${plural(fromAhead, 'member')} paid from money they had paid ahead`, R(fromAhead * c.amount)) : ''}
        ${c.open ? cline('○', `${plural(still, 'member')} still to pay`, R(still * c.amount)) : ''}
        ${x && x.others ? cline('+', `${plural(x.others, 'member')} who ${x.others === 1 ? 'has' : 'have'} not paid registration also paid`, R(x.others * c.amount)) : ''}
      </div>
      <p class="muted">Only active members who have paid the registration fee owe it (also those who joined after ${esc(c.id)} opened, but not those who joined after it was due): ${total} members.</p>
      ${!c.open && ((c.keptOwing || []).length || (c.removedAtClose || []).length) ? (() => {
        const still = ((S.callFig || {})[c.id] || {}).kept || []; // kept owing at closing and not paid yet (from the server)
        return `<p><b>At closing:</b> ${plural((c.keptOwing || []).length, 'member')} kept owing${(c.removedAtClose || []).length ? `, ${plural(c.removedAtClose.length, 'member')} removed (rule 7.2)` : ''}.</p>
          ${still.length ? `<h3>Still owing ${esc(c.id)} (${still.length})</h3>${still.slice(0, 400).map((e) => `<div class="urow"><span>${esc(e.bp)} · ${esc(e.n)} ${esc(e.s)}${e.hold ? ' · on hold' : ''}</span></div>`).join('')}` : `<p class="ok">✓ Everyone kept owing has paid it.</p>`}`;
      })() : ''}
      ${c.paidAmount ? `${kv([[c.paidVia ? 'Paid for the family' : 'Family received', `${R(c.paidAmount)} on ${fmtDate(c.paidAt)}${c.paidVia ? ` (through ${c.paidVia.name})` : ''}`]])}
        ${c.payoutProof ? `<p class="ok">✓ Proof the family was paid · added by ${esc(c.payoutProof.by)}, ${esc(fmtDate(c.payoutProof.at))} <button class="lnk" type="button" data-file="${esc(c.payoutProof.file)}">View</button></p>` : `<p class="warn">${c.paidVia ? `Waiting for ${esc(c.paidVia.name)}'s proof that the family was paid.` : 'Add the bank\'s proof that the family was paid.'}</p>`}
        ${full() && c.requestNo ? `<details class="fold"><summary>${c.payoutProof ? 'Replace the proof' : 'Add the proof the family was paid'}</summary><label for="ppf-${esc(c.id)}">Proof of payment (photo or PDF)</label><input id="ppf-${esc(c.id)}" type="file" accept="image/*,application/pdf"><button class="btn" type="button" data-pproof="${esc(c.requestNo)}" data-pcall="${esc(c.id)}">Save the proof</button></details>` : ''}<a class="btn wa" href="${esc(shareWa(afterMsg(c)))}" target="_blank" rel="noopener">Send the thank-you note to the group</a>${c.open ? '' : `<button class="btn alt" type="button" data-thanks="${esc(c.id)}">Make a thank-you picture</button>`}` : ''}
      <details><summary>More about ${esc(c.id)}</summary>${kv([['Amount', R(c.amount)], ['Opened', fmtWhen(c.openedAt)], ['Due', fmtWhen(c.due)], ['Request', c.requestNo]])}</details>
      ${c.open ? `<h3>Still to pay (${still})</h3>${owe.slice(0, 400).map((e) => `<div class="urow"><span>${esc(e.bp)} · ${esc(e.n)} ${esc(e.s)}${e.hold ? ' · on hold' : ''}</span>${wa(e.c, '') ? `<a class="mini ${(c.reminded || {})[e.bp] ? 'done' : ''}" data-remind="${esc(c.id)}|${esc(e.bp)}" target="_blank" rel="noopener" href="${esc(wa(e.c, callRemindMsg(c, e, S.owesAll ? S.owesAll(e) : null)))}">${(c.reminded || {})[e.bp] ? 'Reminded ✓' : 'Remind'}</a>` : ''}</div>`).join('')}
        <a class="btn wa" href="${esc(shareWa(groupMsg(c)))}" target="_blank" rel="noopener">Share with the members' group</a>
        <button class="btn alt" type="button" data-prog="${esc(c.id)}" data-got="${done * c.amount}">Make a progress picture</button>
        <button class="btn alt" type="button" data-thanks="${esc(c.id)}">Make a thank-you picture</button>
        <div class="row tools"><button class="btn" type="button" data-rqall="${esc(c.id)}">Remind all</button><button class="btn alt" type="button" data-callcsv="${esc(c.id)}">Download for Excel</button></div>
        <button class="btn bad" type="button" data-close="${esc(c.id)}">Close this contribution</button>` : ''}</details>`;
}
/** Money members paid ahead: how much is held now, and a short sum showing how it got there. */
function aheadCard(a) {
  const p = a.pot, lv = a.levy, used = a.calls.filter((c) => c.fromCredit > 0);
  return `<h2 class="sec">Money paid ahead</h2><div class="card">
      <p class="lead2"><b>${R(p.left)}</b> is held for ${plural(p.holders, 'member')} to pay future contributions.</p>
      <p class="muted">That pays ${plural(p.whole, 'contribution')} (${R(p.whole * lv)}).${p.rest ? ` ${R(p.rest)} is in amounts too small to pay a contribution yet.` : ''} When a contribution opens, it is paid from this money first.</p>
      <h3>How we got to ${R(p.left)}</h3>
      <div class="clist">
        ${cline('+', 'Paid ahead by members', R(p.receivedMember))}
        ${cline('+', 'Extra credit added by admins', R(p.receivedAdmin), 'when someone paid too much or paid twice')}
        ${p.removed ? cline('−', 'Taken off by admins', R(p.removed), 'corrections') : ''}
        ${used.map((c) => cline('−', `Used to pay ${esc(c.id)}`, R(c.fromCredit * c.amount), plural(c.fromCredit, 'member'))).join('')}
        ${p.leftReturn ? cline('−', 'To give back to members who left', R(p.leftReturn), plural(p.returning, 'member')) : ''}
        ${cline('=', '<b>Held now</b>', R(p.left))}
      </div>
      ${p.balanced ? '<p class="ok">✓ This adds up with what each member holds.</p>' : `<p class="err">This does not add up with what each member holds (a difference of ${R(Math.abs(p.creditAll - p.expected))}). Check the members' credit histories.</p>`}
      ${a.holders.length ? `<details><summary>Who has money paid ahead (${a.holders.length})</summary>${a.holders.map((h) => person(h, `${R(h.credit)}${h.whole ? ` · pays ${plural(h.whole, 'contribution')}` : ''}${h.rest ? ` + ${R(h.rest)}` : ''}`)).join('')}</details>` : ''}
      ${a.returning.length ? `<details><summary>To give back to members who left (${a.returning.length})</summary>${a.returning.map((h) => person(h, R(h.credit))).join('')}</details>` : ''}</div>`;
}
/** One line about today. */
function todayLine(a) {
  const t = a.today;
  const parts = [`${plural(t.paidDirect, 'member')} paid a contribution (${R(t.paidDirectAmount)})`];
  if (t.fromAdvance) parts.push(`${plural(t.fromAdvance, 'member')} ${t.fromAdvance === 1 ? 'was' : 'were'} paid from money paid ahead (${R(t.fromAdvanceAmount)})`);
  if (t.newAdvance) parts.push(`${plural(t.newAdvance, 'contribution')} ${t.newAdvance === 1 ? 'was' : 'were'} paid ahead for later (${R(t.newAdvanceAmount)})`);
  return `<h2 class="sec">Today · ${esc(fmtDate(t.date))}</h2><div class="card"><p style="margin:0">${parts.join('; ')}.</p></div>`;
}
export async function callsView() {
  busy(true);
  let calls = [], adv = null;
  let fig = {};
  try {
    calls = (await getDocs(query(collection(db, sp() + '/calls'), orderBy('openedAt', 'desc'), limit(30)))).docs.map((d) => d.data());
    // Who owes each contribution is worked out on the server (the member list stays there).
    if (calls.length) fig = (await roster('calls', { ids: calls.map((c) => c.id), owing: true })).calls;
  } catch (e) { toast(e.message); } finally { busy(false); }
  if (full()) { try { adv = await run('adminAdvanceFigures', {}, false); } catch (e) { adv = null; } }
  const oweOf = (c) => (fig[c.id] || {}).owe || [];
  // Every open contribution a member still owes, oldest first (what their money pays first).
  const msOf = (v) => (v && v.toMillis ? v.toMillis() : v ? Date.parse(v) || 0 : 0);
  const openOldest = calls.filter((x) => x.open).sort((a, b) => msOf(a.openedAt) - msOf(b.openedAt));
  const owesAll = (e) => (e.owes || []).map((id) => calls.find((x) => x.id === id)).filter(Boolean);
  S.owesAll = owesAll; S.openOldest = openOldest; S.oweOf = oweOf; S.callList = calls; S.callFig = { ...S.callFig, ...fig };
  const card = (c) => callCard(c, adv && adv.calls.find((z) => z.id === c.id), oweOf(c), (fig[c.id] || {}).liable || 0);
  const open = calls.filter((c) => c.open), closed = calls.filter((c) => !c.open);
  view(`<section>${back()}<h1>Contributions</h1>
    ${open.map(card).join('')}
    ${adv ? aheadCard(adv) : ''}
    ${adv ? todayLine(adv) : ''}
    ${closed.length ? `<h2 class="sec">Closed</h2>${closed.map(card).join('')}` : ''}
    ${calls.length ? '' : empty('No contributions yet. One opens when a support request is approved.')}</section>`);
  $('app').querySelectorAll('[data-rqall]').forEach((b) => { b.onclick = () => {
    const c = calls.find((x) => x.id === b.dataset.rqall); if (!c) return;
    remindQueue(oweOf(c).filter((e) => !(c.reminded || {})[e.bp]), (e) => callRemindMsg(c, e, owesAll(e)),
      (e) => run('adminMarkReminded', { callId: c.id, bp: e.bp }, false).catch(() => {}));
  }; });
  $('app').querySelectorAll('[data-callcsv]').forEach((b) => { b.onclick = () => { const c = calls.find((x) => x.id === b.dataset.callcsv); if (c) downloadCsv(`${c.id} still to pay`, ROSTER_HEAD, rosterRows(oweOf(c))); }; });
}
export async function reportView() {
  busy(true);
  let pays = [], reqs = [];
  try {
    pays = (await getDocs(query(collection(db, sp() + '/payments'), where('status', '==', 'confirmed')))).docs.map((d) => d.data());
    reqs = (await getDocs(query(collection(db, sp() + '/requests'), where('status', '==', 'paid')))).docs.map((d) => d.data());
  } catch (e) { toast(e.message); } finally { busy(false); }
  const months = {};
  const mk = (v) => { const d = v && v.toDate ? v.toDate() : null; return d ? d.toISOString().slice(0, 7) : 'unknown'; };
  pays.forEach((p) => { const k = mk(p.decidedAt || p.receivedAt); months[k] = months[k] || { in: 0, reg: 0, con: 0, out: 0, n: 0 }; months[k].in += Number(p.amount || 0); months[k].n++; (p.items || []).includes('REG') ? months[k].reg++ : months[k].con++; });
  reqs.forEach((r) => { const k = mk(r.paidAt); months[k] = months[k] || { in: 0, reg: 0, con: 0, out: 0, n: 0 }; months[k].out += Number(r.paidAmount || 0); }); // what the family was actually paid, not the limit
  const rows = Object.keys(months).sort().reverse();
  const chartItems = Object.keys(months).filter((k) => k !== 'unknown').sort().slice(-8).map((k) => ({ l: mLabel(k), v: months[k].in }));
  const tot = rows.reduce((t, k) => ({ in: t.in + months[k].in, out: t.out + months[k].out, n: t.n + months[k].n }), { in: 0, out: 0, n: 0 });
  const kR = (v) => 'R' + (v >= 1000 ? Math.round(v / 100) / 10 + 'k' : v);
  view(`<section>${backMore()}<h1>Monthly report</h1>${rows.length ? `<div class="wkgrid"><div class="wk"><div class="wkl">Money in (all time)</div><div class="wkv">${R(tot.in)}</div></div><div class="wk"><div class="wkl">Paid out</div><div class="wkv">${R(tot.out)}</div></div><div class="wk"><div class="wkl">Confirmed payments</div><div class="wkv">${tot.n}</div></div><div class="wk"><div class="wkl">Balance (in less out)</div><div class="wkv">${R(tot.in - tot.out)}</div></div></div>
    <div class="card"><h3 class="ch" style="margin-top:0">Money in per month</h3>${barsSvg(chartItems, kR)}</div>
    <div class="card"><h3 class="ch" style="margin-top:0">Payments confirmed per month</h3>${barsSvg(Object.keys(months).filter((k) => k !== 'unknown').sort().slice(-8).map((k) => ({ l: mLabel(k), v: months[k].n })), (v) => String(v))}</div><div class="card tbl"><table class="t"><thead><tr><th align="left">Month</th><th align="right">Money in</th><th align="right">Payments</th><th align="right">Paid out</th></tr></thead><tbody>
    ${rows.map((k) => `<tr><td>${esc(k)}</td><td align="right">${R(months[k].in)}</td><td align="right">${months[k].n}</td><td align="right">${R(months[k].out)}</td></tr>`).join('')}</tbody></table></div>
    <p class="muted">Money in counts confirmed payments by the month they were confirmed. Paid out counts support requests marked paid.</p>` : empty('No confirmed payments yet.')}</section>`);
}
export async function logView() {
  busy(true);
  let rows = [];
  try { rows = (await getDocs(query(collection(db, sp() + '/log'), orderBy('at', 'desc'), limit(400)))).docs.map((d) => d.data()); } catch (e) { toast(e.message); } finally { busy(false); }
  // A filter: words (a BP number, a payment number, an action) and which admin, over the latest 400 entries.
  const admins = [...new Set(rows.map((r) => r.admin).filter(Boolean))].sort();
  view(`<section>${backMore()}<h1>Activity log</h1>
    <div class="card logf"><label for="lg-q">Find</label><input id="lg-q" type="search" placeholder="BP, payment number or action" autocomplete="off">
    <label for="lg-a">Admin</label><select id="lg-a"><option value="">Everyone</option>${admins.map((a) => `<option>${esc(a)}</option>`).join('')}</select>
    <p class="muted" id="lg-n" aria-live="polite"></p></div>
    <div class="card" id="lg-list"></div></section>`);
  const paint = () => {
    const q = $('lg-q').value.trim().toLowerCase(), a = $('lg-a').value;
    const hit = rows.filter((r) => (!a || r.admin === a) && (!q || `${r.action} ${r.details || ''} ${r.admin}`.toLowerCase().includes(q)));
    $('lg-n').textContent = q || a ? `${hit.length} of the latest ${rows.length}` : `The latest ${rows.length}`;
    $('lg-list').innerHTML = hit.map((r) => `<p><b>${esc(fmtWhen(r.at))}</b> · ${esc(r.admin)}: ${esc(r.action)}${r.details ? ' · <span class="muted">' + esc(r.details) + '</span>' : ''}</p>`).join('') || `<p class="muted">${rows.length ? 'Nothing matches.' : 'Nothing yet.'}</p>`;
  };
  $('lg-q').oninput = paint; $('lg-a').onchange = paint; paint();
}
export function addView() {
  view(`<section>${backMore()}<h1>Add a member</h1><div class="card">
    <label for="nm-n">Name(s)</label><input id="nm-n"><label for="nm-s">Surname</label><input id="nm-s"><label for="nm-c">Cellphone</label><input id="nm-c" inputmode="tel">
    <p class="muted">They join the main list if there is space, otherwise the waiting list. They get a BP number and a secret code.</p>
    <div class="err" id="nm-e" role="alert"></div><button class="btn" type="button" id="nm-go">Add member</button><div id="nm-out"></div></div></section>`);
  $('nm-go').onclick = () => run('adminAddMember', { name: $('nm-n').value, surname: $('nm-s').value, cell: $('nm-c').value }, 'Saving…').then((r) => {
    $('nm-out').innerHTML = `<p class="ok">${esc(r.bp)} added (${esc(r.status === 'active' ? 'main list' : 'waiting list')}). Secret code: <b>${esc(r.code)}</b>. It is shown only now.</p><a class="btn wa" href="${esc(r.invite)}" target="_blank" rel="noopener">Send welcome on WhatsApp</a>`;
  }, (e) => { $('nm-e').textContent = e.message; });
}
const waitMsg = (r) => `Asked. It takes effect on ${new Date(r.applyAtMs).toLocaleString('en-ZA', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} unless an admin stops it (shown on Home). Payouts are paused until then.`;
export async function adminsView() {
  busy(true);
  let rows = [];
  try { rows = (await getDocs(collection(db, sp() + '/admins'))).docs.map((d) => d.data()); } catch (e) { toast(e.message); } finally { busy(false); }
  view(`<section>${backMore()}<h1>Admins</h1><div class="card">${rows.map((a) => `<div class="urow"><span><b>${esc(a.name)}</b> · ${esc(a.email)} · ${esc(sc(a.role))}${a.hasPin ? ' · has a PIN' : ''}</span><span>${full() ? `<button class="mini alt" type="button" data-pin="${esc(a.email)}" data-name="${esc(a.name)}">New PIN</button>` : ''}${a.email !== S.me.email ? ` <button class="mini alt" type="button" data-rmadm="${esc(a.email)}">Remove</button>` : ''}</span></div>`).join('')}</div>
    <div id="pin-out"></div>
    ${S.me.owner ? `<h2 class="sec">Who approves payouts</h2><div class="card"><p class="muted">Every person ticked must approve a payout to a family before the money is sent.</p>
      ${rows.filter((a) => a.role === 'full').map((a) => `<label class="check"><input type="checkbox" data-appr="${esc(a.email)}" ${approvers().some((x) => x.email === a.email) ? 'checked' : ''}><span>${esc(a.name)}</span></label>`).join('')}
      <button class="btn" type="button" id="ap-go">Save</button></div>` : ''}
    ${S.me.owner ? `<h2 class="sec">Death certificates</h2><div class="card"><p class="muted">How long to keep a death certificate after the family is paid. After that it is deleted each night (the request and its details stay). This keeps less personal information.</p>
      <label for="cm-m">Keep for</label><select id="cm-m">${[0, 6, 12, 24, 36, 60].map((m) => `<option value="${m}" ${Number(S.soc.certMonths || 0) === m ? 'selected' : ''}>${m ? `${m} months` : 'Always (never delete)'}</option>`).join('')}</select>
      <button class="btn" type="button" id="cm-go">Save</button></div>` : ''}
    <details class="card fold"><summary><h2>Add or change an admin</h2></summary><label for="ad-n">Name</label><input id="ad-n"><label for="ad-e">Google account email</label><input id="ad-e" type="email">
    <label for="ad-r">Role</label><select id="ad-r"><option value="full">Full (money and payouts)</option><option value="limited">Limited (no money)</option></select>
    <button class="btn" type="button" id="ad-go">Save</button></details></section>`);
  if ($('ap-go')) $('ap-go').onclick = () => run('adminSetPayoutApprovers', { emails: [...document.querySelectorAll('[data-appr]:checked')].map((c) => c.dataset.appr) }, 'Saving…')
    .then((r) => { S.soc.payoutApprovers = r.approvers; toast(r.waiting ? waitMsg(r) : 'Saved'); adminsView(); }, (e) => toast(e.message));
  $('ad-go').onclick = () => run('adminSetAdmin', { email: $('ad-e').value, name: $('ad-n').value, role: $('ad-r').value }, 'Saving…').then((r) => { toast(r && r.waiting ? waitMsg(r) : 'Saved'); adminsView(); }, (e) => toast(e.message));
  if ($('cm-go')) $('cm-go').onclick = () => run('adminSetCertMonths', { months: Number($('cm-m').value) }, 'Saving…').then((r) => { S.soc.certMonths = r.months; toast('Saved'); }, (e) => toast(e.message));
  $('app').querySelectorAll('[data-pin]').forEach((b) => { b.onclick = () => twoStep(b, () => run('adminNewPin', { email: b.dataset.pin }, 'Making a new PIN…').then((r) => {
    $('pin-out').innerHTML = `<div class="card"><p class="ok">New PIN for ${esc(b.dataset.name)}: <b>${esc(r.pin)}</b>. It is shown only now. Their old PIN no longer works.</p><p class="muted">Give it to them in person or by phone, not in a group chat.</p></div>`;
  }, (e) => toast(e.message))); });
  $('app').querySelectorAll('[data-rmadm]').forEach((b) => { b.onclick = () => twoStep(b, () => run('adminSetAdmin', { email: b.dataset.rmadm, role: null }, 'Removing…').then(() => { toast('Removed. Their access stopped at once.'); adminsView(); }, (e) => toast(e.message))); });
}

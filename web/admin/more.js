// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// The More screens: WhatsApp work list, week, possible doubles list, bank deposits, ledger, ideas,
// insights, usage, errors, PIN, POPIA, notices and how-to videos.
import { admin, db, collection, query, orderBy, limit, getDocs } from './backend.js';
import { esc, fmtDate, fmtWhen, R, wa, first, sc } from './format.js';
import { recordForm } from './record.js';
import { home } from './app.js';
import { $, S, full, sp } from './state.js';
import { view, back, run, toast, empty, busy, kv, twoStep } from './shell.js';
import { ring, barsSvg } from './todo.js';
import { askText, recDeps } from './todoitems.js';
import { downloadCsv } from './members.js';

/* ---------- WhatsApp work list (invites with a new code, family-list reminders) ---------- */
const SEND = { kind: 'invite', group: '', list: [], i: 0 };
export async function sendView() {
  view(`<section>${back()}<h1>Send WhatsApp messages</h1><div class="card">
    <label for="sd-k">Message</label><select id="sd-k"><option value="invite">Invite + secret code</option><option value="family">Family list reminder</option></select>
    <label for="sd-g">Group</label><select id="sd-g"><option value="">All</option><option>A</option><option>B</option><option>C</option><option value="D">D · joined online or new number</option></select>
    <button class="btn alt" type="button" id="sd-go">Show next member</button></div>
    <div id="sd-box"></div><p class="muted">Send about 30 to 50 at a time, then take a break, so WhatsApp does not see it as spam. An invite gives the member a new secret code; their old code stops working.</p></section>`);
  $('sd-k').value = SEND.kind; $('sd-g').value = SEND.group;
  $('sd-go').onclick = async () => {
    SEND.kind = $('sd-k').value; SEND.group = $('sd-g').value;
    try { SEND.list = (await run('adminSendList', { kind: SEND.kind, group: SEND.group }, 'Loading…')).list; SEND.i = 0; showNextSend(); } catch (e) { toast(e.message); }
  };
}
function showNextSend() {
  const m = SEND.list[SEND.i];
  if (!m) { $('sd-box').innerHTML = empty('Nobody left in this group.'); return; }
  const famMsg = `Sawubona ${m.first}. A reminder from ${S.soc.name || 'the society'}: please register your family list for ${m.bp} so your family can be supported. Open the member page, choose My family and sign in. Thank you!`;
  $('sd-box').innerHTML = `<div class="card"><p class="muted">${SEND.list.length - SEND.i} left${SEND.group ? ' in group ' + esc(SEND.group) : ''}</p><h2>${esc(m.bp)} · ${esc(m.name)}</h2><p>Group ${esc(m.group)} · ${esc(m.cell)}</p>
    ${SEND.kind === 'invite' ? '<button class="btn wa" type="button" id="sd-send">Send invite on WhatsApp</button>' : `<a class="btn wa" id="sd-fam" href="${esc(wa(m.cell, famMsg))}" target="_blank" rel="noopener">Send reminder on WhatsApp</a><button class="btn alt" type="button" id="sd-mark">Mark as sent</button>`}
    <button class="btn alt" type="button" id="sd-skip">Skip</button></div>`;
  $('sd-skip').onclick = () => { SEND.i++; showNextSend(); };
  if ($('sd-send')) $('sd-send').onclick = async () => {
    const w = window.open('', '_blank'); // opened now, so the phone does not block it
    try { const r = await run('adminSendInvite', { bp: m.bp }, 'Making a new code…'); if (w) w.location = r.wa; else location.href = r.wa; SEND.i++; showNextSend(); }
    catch (e) { if (w) w.close(); toast(e.message); }
  };
  if ($('sd-mark')) $('sd-mark').onclick = () => run('adminMarkSent', { bp: m.bp }, false).then(() => { SEND.i++; showNextSend(); }, (e) => toast(e.message));
}

export async function weekView() {
  let r = null;
  busy(true);
  try { r = await run('adminWeekly', {}, false); } catch (e) { toast(e.message); } finally { busy(false); }
  if (!r) return;
  const rows = r.text.split('\n').slice(1).map((l) => l.match(/^([^:]+):\s*(.+)$/)).filter((m) => m && !/^Admin page$/.test(m[1]));
  const cell = (m) => { const f = m[2].match(/^(\d+) of (\d+)(.*)$/);
    return f ? `<div class="wk"><div class="wkl">${esc(m[1])}</div><div class="wkv">${esc(f[1])} <small>of ${esc(f[2])}${esc(f[3])}</small></div><div class="bar"><i style="width:${Math.round(100 * f[1] / Math.max(1, f[2]))}%"></i></div></div>`
      : `<div class="wk"><div class="wkl">${esc(m[1])}</div><div class="wkv">${esc(m[2])}</div></div>`; };
  view(`<section>${back()}<h1>Weekly summary</h1><p class="muted">${esc(new Date().toLocaleDateString('en-ZA', { day: 'numeric', month: 'long', year: 'numeric' }))}</p><div class="wkgrid">${rows.map(cell).join('')}</div>
    <div class="card"><h2 style="margin-top:0">Share with the admins</h2><p class="muted">The same summary as a WhatsApp message.</p><details><summary>Show the message</summary><pre class="week">${esc(r.text)}</pre></details>
    <a class="btn wa" href="https://wa.me/?text=${encodeURIComponent(r.text)}" target="_blank" rel="noopener">Share on WhatsApp</a>
    <button class="btn alt" type="button" id="wk-copy">Copy</button></div></section>`);
  $('wk-copy').onclick = () => navigator.clipboard.writeText(r.text).then(() => toast('Copied'), () => toast('Could not copy. Select the text instead.'));
}

export async function dupsView() {
  let r = null;
  busy(true);
  try { r = await run('adminDuplicates', {}, false); } catch (e) { toast(e.message); } finally { busy(false); }
  if (!r) return;
  const who = (x) => `<b>${esc(x.name)}</b><br><span class="muted">${x.personId === 'main' ? 'Main member' : esc(x.relationship || 'Family')} · ${esc(x.bp)} · ${esc(x.member)}</span>`;
  view(`<section>${back()}<h1>People listed twice</h1><p class="muted">The same name on two family lists, or twice on one. Check with the members, then mark "Not the same" or remove the extra entry.</p>
    ${r.pairs.length ? r.pairs.map((p) => `<div class="card dup"><div class="dupp"><span class="dupn">1</span><p>${who(p.a)}</p></div><div class="dupp"><span class="dupn">2</span><p>${who(p.b)}</p></div>
      <div class="dupact"><button class="btn alt" type="button" data-nd="${esc(p.key)}">Not the same person</button>
      ${full() ? [p.a, p.b].filter((x) => x.personId !== 'main').map((x) => `<button class="btn bad" type="button" data-rm="${esc(x.bp)}|${esc(x.personId)}">Remove from ${esc(x.bp)}</button>`).join('') : ''}</div></div>`).join('') : empty('Nobody is listed twice.')}
    ${r.total > r.pairs.length ? `<p class="muted">Showing ${r.pairs.length} of ${r.total}.</p>` : ''}</section>`);
  $('app').querySelectorAll('[data-nd]').forEach((b) => { b.onclick = () => run('adminNotDuplicate', { key: b.dataset.nd }, 'Saving…').then(dupsView, (e) => toast(e.message)); });
  $('app').querySelectorAll('[data-rm]').forEach((b) => { b.onclick = async () => {
    const [bp, personId] = b.dataset.rm.split('|');
    const reason = await askText('Remove this person', { label: 'Why? (kept in the activity log)', value: 'Listed twice', ok: 'Remove', danger: true }); if (!reason) return;
    run('adminFamily', { bp, op: 'remove', personId, reason }, 'Removing…').then(() => { toast('Removed'); dupsView(); }, (e) => toast(e.message));
  }; });
}

export async function depositsView() {
  busy(true);
  let r;
  try { r = await run('adminDeposits', {}, false); } catch (e) { toast(e.message); } finally { busy(false); }
  if (!r) return view(`<section>${back()}<h1>Unlinked bank deposits</h1><p class="err">Could not load. Please try again.</p><button class="btn" type="button" data-go="deposits">Try again</button></section>`);
  const card = (d) => `<div class="card dep"><p><b>R${esc(d.amount)}</b> · ${esc(d.date)}<br><span class="muted">${esc(d.desc)}</span></p>
    ${d.hint ? `<p class="muted">Could be: ${esc(d.hint)}</p>` : ''}
    ${full() ? `<div class="dupact"><button class="btn" type="button" data-link="${esc(d.id)}">Link to member</button>
    <button class="btn alt" type="button" data-aside="${esc(d.id)}">Not a member payment</button></div>` : ''}</div>`;
  view(`<section>${back()}<h1>Unlinked bank deposits</h1>
    <p class="muted">Money on the bank statement that we could not tie to a member. Linking one files a payment to check, and a different admin confirms it.</p>
    <p><b>${r.open.length}</b> waiting · R${esc(r.total)} · ${r.done} dealt with</p>
    ${r.open.length ? r.open.map(card).join('') : empty('Nothing is waiting.')}
    ${full() ? `<details class="card fold"><summary><h2>Add a deposit</h2></summary>
      <label>Date<input id="dp-d" type="date"></label><label>Amount (R)<input id="dp-a" inputmode="decimal"></label>
      <label>Description (as on the statement)<input id="dp-t" maxlength="120"></label><button class="btn" type="button" id="dp-go">Add</button></details>` : ''}</section>`);
  $('app').querySelectorAll('[data-link]').forEach((b) => { b.onclick = () => {
    const id = b.dataset.link, d = r.open.find((x) => x.id === id); if (!d) return;
    const box = document.createElement('div'); b.replaceWith(box);
    recordForm(box, { askBp: true, fixed: { amount: d.amount, date: d.date }, saveLabel: 'Link to this member',
      save: (x) => run('adminDepositAssign', { id, bp: x.bp, items: x.items }, 'Saving…'), done: () => setTimeout(depositsView, 1500) }, recDeps);
    box.querySelector('input').focus();
  }; });
  $('app').querySelectorAll('[data-aside]').forEach((b) => { b.onclick = async () => {
    const reason = await askText('Set this deposit aside', { label: 'Why? (kept in the activity log)', ok: 'Set aside' }); if (!reason) return;
    run('adminDepositAssign', { id: b.dataset.aside, ignore: true, reason }, 'Saving…').then(() => { toast('Set aside'); depositsView(); }, (e) => toast(e.message));
  }; });
  if ($('dp-go')) $('dp-go').onclick = () => run('adminDepositAdd', { date: $('dp-d').value, amount: Number($('dp-a').value), desc: $('dp-t').value }, 'Saving…').then(() => { toast('Added'); depositsView(); }, (e) => toast(e.message));
}

/** The money ledger (full admins): every rand in and out of the fund, the balance, and other money waiting for a second admin. */
const LEDGER_PAGE = 60;
export async function ledgerView(shown = LEDGER_PAGE) {
  busy(true);
  let r;
  try { r = await run('adminLedger', {}, false); } catch (e) { toast(e.message); } finally { busy(false); }
  if (!r) return view(`<section>${back()}<h1>Money ledger</h1><p class="err">Could not load. Please try again.</p><button class="btn" type="button" data-go="ledger">Try again</button></section>`);
  const t = r.totals, c = r.check;
  const sign = (e) => (e.dir === 'in' ? '+' : '−') + R(e.amount);
  const what = (e) => (e.kind === 'payment' ? `Payment ${e.ref} · ${e.bp}` : e.kind === 'credit' ? `Added as credit · ${e.bp}` : e.kind === 'payout' ? `Paid to the family · ${e.ref}` : `${e.dir === 'in' ? 'Other money in' : 'Money out'} · ${e.ref}`);
  const row = (e) => `<div class="urow"><span><b>${esc(what(e))}</b><br><span class="muted">${esc(e.day)}${e.note ? ' · ' + esc(e.note) : ''}${e.by ? ' · ' + esc(e.recordedBy ? `${e.recordedBy}, confirmed by ${e.by}` : e.by) : ''}</span></span><b class="amt${e.dir === 'in' ? ' ok' : ''}">${esc(sign(e))}</b></div>`;
  const wait = (o) => `<div class="urow"><span><b>${o.dir === 'in' ? 'Money in' : 'Money out'} · ${esc(R(o.amount))}</b> · ${esc(o.no)}<br><span class="muted">${esc(o.day)} · ${esc(o.reason)} · ref ${esc(o.bankRef)} · recorded by ${esc(o.recordedBy)}</span></span>
    ${o.mine ? '<span class="chip warn">Another admin confirms</span>' : `<span class="row"><button class="mini" type="button" data-oc="${esc(o.no)}">Confirm</button><button class="mini alt" type="button" data-or="${esc(o.no)}">Not accepted</button></span>`}</div>`;
  const checkHtml = c.ok
    ? '<p class="ok">✓ Every confirmed payment and every payout to a family is in the ledger.</p>'
    : `<div class="card"><p class="err"><b>The ledger does not match the payments yet.</b></p><p class="muted">${c.missing.length ? `${c.missing.length} not in the ledger yet. ` : ''}${c.wrong.length ? `${c.wrong.length} with a different amount: ${esc(c.wrong.join(', '))}. ` : ''}${c.extra.length ? `${c.extra.length} for a payment or request that is not confirmed or paid: ${esc(c.extra.join(', '))}.` : ''}</p>
      ${S.me.owner && c.missing.length ? '<button class="btn" type="button" id="lg-fill">Add the earlier money to the ledger</button>' : ''}</div>`;
  view(`<section>${back()}<h1>Money ledger</h1>
    <p class="muted">Every rand that came into the fund or went out. Nothing here is ever changed or deleted: a mistake is put right with a new entry.</p>
    <div class="wkgrid"><div class="wk"><div class="wkl">Balance (in less out)</div><div class="wkv">${R(t.balance)}</div></div>
      <div class="wk"><div class="wkl">Held for members (paid ahead)</div><div class="wkv">${R(r.held)}</div></div>
      <div class="wk"><div class="wkl">Money in</div><div class="wkv">${R(t.in)}</div></div><div class="wk"><div class="wkl">Money out</div><div class="wkv">${R(t.out)}</div></div></div>
    ${checkHtml}
    <h2 class="sec">Where it came from and went</h2><div class="card">${kv([['Joining fees', R(t.reg)], ['Contributions', R(t.contrib)], ['Paid ahead', R(t.ahead)],
      ['More (or less) than was due', t.extra ? R(t.extra) : ''], ['Other money in', t.otherIn ? R(t.otherIn) : ''], ['Paid to families', R(t.payouts)], ['Other money out', R(t.otherOut)]])}</div>
    ${r.waiting.length ? `<h2 class="sec">Waiting for a second admin <small>${r.waiting.length}</small></h2><div class="card">${r.waiting.map(wait).join('')}</div>` : ''}
    ${S.me.owner ? `<details class="card fold" id="lg-cr"><summary><h2>Money added as credit</h2></summary>
      <p class="muted">Before 1.48.4, admins could add a member's advance payment straight onto their credit, so the money never came into the ledger. This finds those entries. Untick any that are not real money in (for example credit that was later taken off as counted twice), then add the rest once.</p>
      <div id="lg-crl"></div><button class="btn alt" type="button" id="lg-crf">Find them</button></details>` : ''}
    <details class="card fold"><summary><h2>Record other money</h2></summary>
      <p class="muted">For money in or out that is not a member's payment or a family's payout: costs, bank charges, corrections. A different admin confirms it before it counts.</p>
      <label>In or out<select id="lg-dir"><option value="out">Money out</option><option value="in">Money in</option></select></label>
      <label>Amount (R, whole rands)<input id="lg-amt" inputmode="numeric"></label><label>Date (as on the bank statement)<input id="lg-day" type="date"></label>
      <label>What was it for?<input id="lg-why" maxlength="120" placeholder="e.g. Admin costs"></label><label>Reference on the bank statement<input id="lg-ref" maxlength="60"></label>
      <button class="btn" type="button" id="lg-add">Save: a different admin confirms</button></details>
    <h2 class="sec">Entries <small>${t.count}, newest first</small></h2>
    <div class="card">${r.entries.length ? r.entries.slice(0, shown).map(row).join('') : '<p class="muted">Nothing in the ledger yet.</p>'}</div>
    ${r.entries.length > shown ? '<button class="btn alt" type="button" id="lg-more">Show more</button>' : ''}
    ${r.entries.length ? '<button class="btn alt" type="button" id="lg-csv">Download for Excel</button>' : ''}</section>`);
  const again = () => ledgerView(shown);
  $('lg-add').onclick = () => run('adminOtherAdd', { dir: $('lg-dir').value, amount: Number($('lg-amt').value), day: $('lg-day').value, reason: $('lg-why').value, bankRef: $('lg-ref').value }, 'Saving…')
    .then((x) => { toast(`${x.no} saved. A different admin confirms it.`); again(); }, (e) => toast(e.message));
  $('app').querySelectorAll('[data-oc]').forEach((b) => { b.onclick = () => twoStep(b, () => run('adminOtherDecide', { no: b.dataset.oc, decision: 'confirmed' }, 'Saving…').then(() => { toast('Confirmed. It is in the ledger.'); again(); }, (e) => toast(e.message))); });
  $('app').querySelectorAll('[data-or]').forEach((b) => { b.onclick = async () => {
    const note = await askText('Not accepted', { label: 'Why? (the admin who recorded it sees this)', ok: 'Not accepted', danger: true }); if (!note) return;
    run('adminOtherDecide', { no: b.dataset.or, decision: 'rejected', note }, 'Saving…').then(() => { toast('Not accepted'); again(); }, (e) => toast(e.message));
  }; });
  if ($('lg-more')) $('lg-more').onclick = () => ledgerView(shown + LEDGER_PAGE);
  if ($('lg-csv')) $('lg-csv').onclick = () => downloadCsv('money-ledger', ['Date', 'Entry', 'In or out', 'Amount', 'Reference', 'BP', 'Joining fee', 'Contributions', 'Paid ahead', 'More or less than due', 'Note', 'Confirmed by'],
    r.entries.map((e) => [e.day, e.id, e.dir === 'in' ? 'In' : 'Out', e.amount, e.ref, e.bp, ...(e.parts ? [e.parts.reg, e.parts.contrib, e.parts.ahead, e.parts.extra] : ['', '', '', '']), e.note, e.by]));
  if ($('lg-crf')) $('lg-crf').onclick = async () => {
    let d; try { d = await run('adminLedgerCredits', { dry: true }, 'Checking…'); } catch (e) { return toast(e.message); }
    if (!d.found.length) { $('lg-crl').innerHTML = '<p class="ok">✓ Nothing left to add: every credit entry is in the ledger.</p>'; $('lg-crf').classList.add('hide'); return; }
    const sum = () => [...document.querySelectorAll('[data-crid]')].filter((x) => x.checked).reduce((t, x) => t + Number(x.dataset.amt), 0);
    $('lg-crl').innerHTML = `${d.found.map((c) => `<label class="check"><input type="checkbox" data-crid="${esc(c.id)}" data-amt="${c.amount}" checked><span><b>${esc(c.bp)} · ${R(c.amount)}</b> · ${esc(c.kind === 'ahead' ? 'paid ahead' : 'paid more')}<br><span class="muted">${esc(c.day)} · ${esc(c.member)} · added by ${esc(c.by)}: ${esc(c.reason)}${c.ref ? ' (' + esc(c.ref) + ')' : ''}</span></span></label>`).join('')}
      <p><b id="lg-crs"></b></p><button class="btn" type="button" id="lg-cra">Add the ticked ones to the ledger</button>`;
    const paint = () => { $('lg-crs').textContent = `Ticked: ${R(sum())}`; }; paint();
    $('lg-crl').onchange = paint; $('lg-crf').classList.add('hide');
    $('lg-cra').onclick = async () => {
      const skip = [...document.querySelectorAll('[data-crid]')].filter((x) => !x.checked).map((x) => x.dataset.crid);
      const ok = await askText('Add money added as credit', { label: `This adds ${d.found.length - skip.length} entries, ${R(sum())} money in, to the ledger. It cannot be undone (a mistake is put right with a new entry). Type ADD to go ahead.` });
      if (!ok) return;
      if (ok.trim().toUpperCase() !== 'ADD') return toast('Nothing was added.');
      run('adminLedgerCredits', { skip }, 'Adding…').then((x) => { toast(`${x.added} entries added (${R(x.total)}).`); again(); }, (e) => toast(e.message));
    };
  };
  if ($('lg-fill')) $('lg-fill').onclick = async () => {
    let d; try { d = await run('adminLedgerBackfill', { dry: true }, 'Checking…'); } catch (e) { return toast(e.message); }
    const ok = await askText('Add the earlier money', { label: `This adds ${d.payments} confirmed payment${d.payments === 1 ? '' : 's'} (${R(d.totals.in)} in) and ${d.payouts} payout${d.payouts === 1 ? '' : 's'} (${R(d.totals.out)} out)${d.skipped.length ? `. Paid requests without an amount are left out: ${d.skipped.join(', ')}` : ''}. Type ADD to go ahead.`, ok: 'Add to the ledger' });
    if (!ok) return;
    if (ok.trim().toUpperCase() !== 'ADD') return toast('Nothing was added.');
    run('adminLedgerBackfill', {}, 'Adding…').then((x) => { toast(`${x.added} entries added.`); again(); }, (e) => toast(e.message));
  };
}

export async function ideasView() {
  busy(true);
  let r;
  try { r = await run('adminIdeas', {}, false); } catch (e) { toast(e.message); } finally { busy(false); }
  if (!r) return view(`<section>${back()}<h1>Ideas and problems</h1><p class="err">Could not load. Please try again.</p><button class="btn" type="button" data-go="ideas">Try again</button></section>`);
  const ST = ['new', 'planned', 'doing', 'done', 'not now']; // stored words; shown in sentence case
  const item = (i) => `<div class="idea"><div><span class="tag">${i.kind === 'bug' ? 'Problem' : 'Idea'}</span> <b>${esc(i.title)}</b></div>
    ${i.details ? `<p>${esc(i.details)}</p>` : ''}<p class="muted">${esc(i.by)} · ${new Date(i.at).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short' })}${i.note ? ' · ' + esc(i.note) : ''}</p>
    ${full() ? `<select data-idea="${esc(i.id)}" aria-label="Status">${ST.map((x) => `<option value="${x}"${x === i.status ? ' selected' : ''}>${sc(x)}</option>`).join('')}</select>` : `<span class="st">${esc(sc(i.status))}</span>`}</div>`;
  view(`<section>${back()}<h1>Ideas and problems</h1>
    <p class="muted">This is our suggestion box. Tell us what would make the app better, or what is not working. Please do not put member names or phone numbers here.</p>
    <label>What is it?<select id="ikind"><option value="idea">An idea</option><option value="bug">Something is not working</option></select></label>
    <label>In a few words<input id="ititle" maxlength="100" placeholder="e.g. Show the member's photo on the list"></label>
    <label>More detail (optional)<textarea id="idet" maxlength="600" rows="3"></textarea></label>
    <button class="btn" type="button" id="isend">Send</button>
    <h2 class="sec">What people have sent</h2>${r.items.length ? r.items.map(item).join('') : '<p class="muted">Nothing yet. Be the first!</p>'}</section>`);
  $('isend').onclick = async () => {
    try { await run('adminIdeaAdd', { kind: $('ikind').value, title: $('ititle').value, details: $('idet').value }); toast('Thank you! Your idea is in.'); ideasView(); } catch (e) { toast(e.message); }
  };
  document.querySelectorAll('select[data-idea]').forEach((el) => { el.onchange = async () => { try { await run('adminIdeaSet', { id: el.dataset.idea, status: el.value }); toast('Saved'); } catch (e) { toast(e.message); } }; });
}

/** Screen names as people know them (for the Insights page). */
const SCREEN_NAME = { home: 'Home', signin: 'Sign in', popia: 'Privacy', privacy: 'Privacy notice', family: 'My family', pay: 'Pay', report: 'Report a death', status: 'Check a request', find: 'Find', join: 'Join',
  link: 'Link sign-in', newcode: 'New code', todo: 'To do', member: 'Member page', reg: 'Registration fees', nofam: 'No family list', calls: 'Contributions', log: 'Activity log', add: 'Add a member', admins: 'Admins', send: 'WhatsApp', week: 'Weekly summary',
  dups: 'Listed twice', deposits: 'Bank deposits', ledger: 'Money ledger', errors: 'Problems', usage: 'Insights', ideas: 'Ideas', pin: 'My PIN', popiastats: 'Privacy and rules', bank: 'Bank statement', notice: 'Member notice', tools: 'Repair tools', paused: 'Paused', helpcell: 'Help number', how: 'How-to videos', picture: 'Picture', look: 'Colours' };
const REASON_HINT = { noMember: ['No such member', 'Check the BP number: it may be mistyped, or the person has left.'], cell: ['Cellphone does not match', 'Update the member\'s number on their page.'],
  code: ['Wrong code', 'Give the member a new secret code.'], blocked: ['Blocked after too many tries', 'Wait an hour, or give a new secret code.'] };
async function insightsView() {
  busy(true);
  let r;
  try { r = await run('adminInsights', {}, false); } catch (e) { toast(e.message); } finally { busy(false); }
  if (!r) return view(`<section>${back()}<h1>Insights</h1><p class="err">Could not load the numbers. Please try again.</p><button class="btn" type="button" data-go="usage">Try again</button></section>`);
  const wk = (w) => new Date(w + 'T12:00:00').toLocaleDateString('en-ZA', { day: 'numeric', month: 'short' });
  const dy = (d) => new Date(d + 'T12:00:00').toLocaleDateString('en-ZA', { weekday: 'short' });
  const row = (l, v, note) => `<div class="urow"><span>${esc(l)}${note ? `<br><span class="muted">${esc(note)}</span>` : ''}</span><b>${esc(v)}</b></div>`;
  const hbars = (list) => { const max = Math.max(1, ...list.map((x) => x.n)); return list.length ? list.map((x) => `<div class="hb"><span class="hbl">${esc(SCREEN_NAME[x.screen] || x.screen)}</span><span class="hbt"><i style="width:${Math.max(3, Math.round(100 * x.n / max))}%"></i></span><b>${x.n}</b></div>`).join('') : '<p class="muted">No data yet. Counting started on 25 Nov 2026.</p>'; };
  const u = r.used, si = r.signIn, ss = r.selfService, fu = r.funnels, ad = r.admins;
  const reasons = Object.entries(si.reasons).filter(([, n]) => n).sort((a, b) => b[1] - a[1]);
  const fun = (name, f) => row(name, `${f.opened} → ${f.sent}`, f.opened ? `${Math.round(100 * f.sent / f.opened)}% of those who opened it sent something` : 'No one opened it this week');
  const hrs = (h) => `${String(h).padStart(2, '0')}`;
  const maxBusy = Math.max(1, ...r.busy);
  const busySvg = `<svg class="chart" viewBox="0 0 320 120" role="img" aria-label="Admin actions by hour of day">${r.busy.map((n, h) => { const bh = Math.round(80 * n / maxBusy), x = 8 + h * 12.5; return `<rect x="${x}" y="${96 - bh}" width="9" height="${Math.max(bh, 1)}" rx="2" class="bar1"/>${h % 3 === 0 ? `<text x="${x + 4.5}" y="112" text-anchor="middle" class="ax">${hrs(h)}</text>` : ''}`; }).join('')}</svg>`;
  view(`<section>${back()}<h1>Insights</h1>
    <p class="muted">Counts only. The only names are admins' names in the workload card.</p>
    <div class="card"><h2>Members using the app</h2>
      <div class="ring-row">${ring(u.ever)}<div><div class="n">${u.everN} of ${u.active}</div><div class="l">have signed in at least once</div></div></div>
      ${row('Signed in the last 7 days', u.last7 + '%', `${u.last7N} of ${u.active} active members`)}${row('Signed in today', u.today + '%')}
      <h3 class="ch">Share who signed in, by week</h3>${barsSvg(u.trend.map((t) => ({ l: wk(t.week), v: t.share })), (v) => v + '%')}</div>
    <div class="card"><h2>Sign-in health</h2>
      ${row('Success rate this week', si.ok + si.fail ? si.ratePct + '%' : 'No data yet', `${si.ok} worked, ${si.fail} did not`)}
      ${reasons.length ? reasons.map(([k, n]) => row(REASON_HINT[k][0], n, REASON_HINT[k][1])).join('') : '<p class="muted">No failed sign-ins this week.</p>'}</div>
    <div class="card"><h2>Self-service</h2>
      <h3 class="ch">Payments sent by members, per week</h3>${barsSvg(ss.weeks.map((w) => ({ l: wk(w.week), v: w.members })))}
      <h3 class="ch">Payments recorded by admins, per week</h3>${barsSvg(ss.weeks.map((w) => ({ l: wk(w.week), v: w.admins })))}
      <h3 class="ch">Death reports sent online, per week</h3>${barsSvg(ss.deathReports.map((w) => ({ l: wk(w.week), v: w.n })))}</div>
    <div class="card"><h2>Funnels this week</h2>${fun('Opened Pay → sent proof', fu.pay)}${fun('Opened Report → sent request', fu.report)}</div>
    <div class="card"><h2>Most used screens, 7 days</h2><h3 class="ch">Members</h3>${hbars(r.screens.m)}<h3 class="ch">Admins</h3>${hbars(r.screens.a)}</div>
    <div class="card"><h2>Admin workload</h2>
      ${row('Typical time to confirm a payment', ad.medianHoursToConfirm == null ? 'No data yet' : ad.medianHoursToConfirm + ' hours', 'Proof sent to confirmed (median)')}
      ${row('Oldest item waiting in To do', ad.oldestWaitingHours == null ? 'Nothing waiting' : ad.oldestWaitingHours >= 48 ? Math.round(ad.oldestWaitingHours / 24) + ' days' : ad.oldestWaitingHours + ' hours')}
      ${ad.workload.length ? ad.workload.map((w) => `<h3 class="ch">${esc(w.name)}</h3><div class="card tbl"><table class="t"><thead><tr><th align="left">Day</th><th align="right">Approved</th><th align="right">Confirmed</th><th align="right">Cash</th><th align="right">Keyed in</th></tr></thead><tbody>${w.days.map((d) => `<tr><td>${esc(dy(d.day))}</td><td align="right">${d.approvals}</td><td align="right">${d.confirmed}</td><td align="right">${d.cash}</td><td align="right">${d.keyed}</td></tr>`).join('')}</tbody></table></div>`).join('') : '<p class="muted">No admin actions in the last 7 days.</p>'}</div>
    <div class="card"><h2>Busy hours</h2><p class="muted">Admin actions by hour of day (South African time), last 14 days.</p>${busySvg}</div>
    <div class="card"><h2>Top refusals this week</h2>${r.refusals.length ? r.refusals.map((x) => row(x.message, x.n)).join('') : '<p class="muted">Nothing was refused this week.</p>'}</div>
    <p class="muted ver">Version ${esc(r.version)}. Page counts began on 25 Nov 2026, so earlier days show no data.</p></section>`);
}
export async function usageView() {
  if (S.me.owner) return insightsView();
  busy(true);
  let r;
  try { r = await run('adminUsage', {}, false); } catch (e) { toast(e.message); } finally { busy(false); }
  if (!r) return view(`<section>${back()}<h1>${S.me.owner ? 'Insights' : 'How the app is doing'}</h1><p class="err">Could not load the numbers. Please try again.</p><button class="btn" type="button" data-go="usage">Try again</button></section>`);
  const m = r.members, si = r.signIns, p = r.payments, rt = r.rates, ever = Math.round(100 * m.seenEver / Math.max(m.active, 1));
  const row = (l, v, note) => `<div class="urow"><span>${esc(l)}${note ? `<br><span class="muted">${esc(note)}</span>` : ''}</span><b>${esc(v)}</b></div>`;
  const bars = barsSvg(r.days.map((d) => ({ l: new Date(d.day + 'T12:00:00').toLocaleDateString('en-ZA', { weekday: 'short' }).slice(0, 3), v: d.members })));
  const tips = [];
  if (si.ok7d + si.fail7d >= 10 && rt.signInSuccess7d < 80) tips.push('Many sign-ins are failing. Give those members a new secret code, and remind them to use their BP number and cellphone.');
  if (p.week >= 5 && rt.selfService7d < 40) tips.push('Most payments are still handled by admins. Encourage members to send their own proof of payment on the Pay page.');
  if (p.medianHoursToConfirm != null && p.medianHoursToConfirm > 24) tips.push('Confirming a payment takes more than a day. A quick check each morning and evening will help.');
  if (p.waiting) tips.push(`${p.waiting} payments are waiting to be checked.`);
  if (m.paused) tips.push(`${m.paused} members are paused until their registration fee is confirmed.`);
  if (r.problems.errors24h) tips.push('There were system errors in the last 24 hours. See "Problems and refused requests".');
  view(`<section>${back()}<h1>${S.me.owner ? 'Insights' : 'How the app is doing'}</h1>
    <p class="muted">Counts only: no names, no money amounts. It measures whether members can find what they need without an admin.</p>
    <div class="card"><div class="ring-row">${ring(ever)}<div><div class="n">${m.seenEver} of ${m.active}</div><div class="l">active members have used the new app</div></div></div></div>
    <div class="card"><h2>In the last 24 hours</h2>
      ${row('Members who signed in', m.seen24h)}${row('Sign-ins that worked', si.ok24h, si.fail24h ? `${si.fail24h} did not match` : '')}${row('Refused requests', r.problems.refused24h, 'Mostly wrong codes or numbers')}${row('System errors', r.problems.errors24h)}</div>
    <div class="card"><h2>In the last 7 days</h2>
      ${row('Members who signed in', m.seen7d, `${Math.round(100 * m.seen7d / Math.max(m.active, 1))}% of active members`)}
      ${row('Sign-in success', (si.ok7d + si.fail7d ? rt.signInSuccess7d + '%' : 'No data yet'), 'Sign-ins that worked first time or after a retry')}
      ${row('Payments received', p.week, `${p.slips} sent by members themselves, ${p.byAdmin} recorded by admins`)}
      ${row('Paid without an admin keying it', rt.selfService7d + '%', 'The higher the better: members are helping themselves')}
      ${row('Time to confirm a payment', p.medianHoursToConfirm == null ? 'No data yet' : p.medianHoursToConfirm + ' hours', 'Typical (median)')}
      ${row('Family list saves', r.family.saves7d)}</div>
    <div class="card"><h2>Different members signing in each day</h2>${bars}</div>
    <div class="card"><h2>What this tells you</h2>${tips.length ? `<ul>${tips.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : '<p>Nothing needs attention. The app is working well for members.</p>'}</div>
    <p class="muted ver">Version ${esc(r.version)}. Counting began on 23 Nov 2026, so older days show no data.</p></section>`);
}

export async function errorsView() {
  busy(true);
  let rows = [];
  try { rows = (await getDocs(query(collection(db, sp() + '/errors'), orderBy('at', 'desc'), limit(100)))).docs.map((d) => d.data()); } catch (e) { toast(e.message); } finally { busy(false); }
  const sys = rows.filter((r) => r.kind === 'error' || r.kind === 'browser' || (!r.kind && !r.code)).length, ref = rows.length - sys;
  const TAG = { 'permission-denied': 'Not allowed', unauthenticated: 'Signed out', 'invalid-argument': 'Bad details', 'failed-precondition': 'Rule', 'resource-exhausted': 'Locked', 'not-found': 'Not found', 'already-exists': 'Already there', internal: 'System error', browser: 'Seen on the page' };
  view(`<section>${back()}<h1>Problems and refused requests</h1>
    <p class="muted">Members and admins were shown a friendly message each time. "Not allowed" is usually a wrong BP number, cellphone or secret code, or a sign-in that ran out. A "System error" is a fault: tell the owner if it keeps coming back. Nothing here includes codes or PINs.</p>
    ${rows.length ? `<p class="lead"><b>${sys}</b> system errors · <b>${ref}</b> refused requests (latest 100)</p><div class="card">${rows.map((r) => `<div class="urow"><span><b>${esc(fmtWhen(r.at))}</b> · ${esc(TAG[r.code] || (r.kind === 'error' ? 'System error' : 'Refused'))}${r.fn ? ' · ' + esc(r.fn) : ''}<br>
      <span class="muted">${esc(r.who || '')}${r.what ? ' · ' + esc(r.what) : ''}<br>${esc(r.message || '')}</span></span></div>`).join('')}</div>` : empty('Nothing yet. All good.')}</section>`);
}
export function pinView() {
  view(`<section>${back()}<h1>Change my PIN</h1><div class="card"><p>Your PIN is for signing in with your name. Use 6 to 8 digits and keep it private.</p>
    <label for="pn-o">Current PIN (leave empty if you have never had one)</label><input id="pn-o" type="password" inputmode="numeric" autocomplete="current-password" maxlength="8">
    <label for="pn-n">New PIN</label><input id="pn-n" type="password" inputmode="numeric" autocomplete="new-password" maxlength="8">
    <label for="pn-c">New PIN again</label><input id="pn-c" type="password" inputmode="numeric" autocomplete="new-password" maxlength="8">
    <div class="err" id="pn-e" role="alert"></div><button class="btn" type="button" id="pn-go">Change my PIN</button></div></section>`);
  $('pn-go').onclick = () => {
    $('pn-e').textContent = '';
    if ($('pn-n').value !== $('pn-c').value) { $('pn-e').textContent = 'The two new PINs are not the same.'; return; }
    run('adminChangePin', { oldPin: $('pn-o').value, newPin: $('pn-n').value }, 'Saving…').then(() => { if (admin.pinToken) { toast('Your PIN is changed. Please sign in again.'); admin.signOut(); } else { toast('Your PIN is changed.'); home(); } }, (e) => { $('pn-e').textContent = e.message; });
  };
}
export async function popiaStatsView() {
  busy(true);
  let r = null;
  try { r = await run('adminPopiaStats', {}, false); } catch (e) { toast(e.message); } finally { busy(false); }
  if (!r) return;
  const what = r.rulesVersion ? 'the updated rules and the privacy notice' : 'the privacy notice';
  const msg = (m) => `Sawubona ${first(m.name)}. ${S.soc.name || 'Our group'}: please open the member page and accept ${what} for ${m.bp}. It takes one minute. Thank you!`;
  const rows = [['Privacy notice version', r.version]];
  if (r.rulesVersion) rows.push(['Rules version', r.rulesVersion], ['Accepted the rules', `${r.rulesAccepted} of ${r.active}`]);
  rows.push([r.rulesVersion ? 'Accepted both' : 'Active members who accepted', `${r.accepted} of ${r.active}`], ['On the waiting list', r.waiting]);
  const lacks = (m) => (r.rulesVersion && m.rules === false && m.privacy === false ? 'Rules and privacy' : r.rulesVersion && m.rules === false ? 'Rules' : 'Privacy');
  view(`<section>${back()}<h1>${r.rulesVersion ? 'Privacy and rules' : 'POPIA acceptance'}</h1><div class="card">${kv(rows)}
    <div class="bar"><i style="width:${r.active ? Math.round(100 * r.accepted / r.active) : 0}%"></i></div></div>
    <div class="card"><h2>Admins</h2>${r.admins.map((a) => `<div class="urow"><span>${esc(a.name)}</span><span>${a.ok ? 'Accepted ' + esc(fmtDate(a.when)) : 'Not yet'}</span></div>`).join('')}</div>
    <h2 class="sec">Not accepted yet (${r.missing.length})</h2>
    ${r.missing.length ? r.missing.map((m) => `<div class="urow"><button class="item" type="button" data-bp="${esc(m.bp)}"><span class="nm">${esc(m.bp)} · ${esc(m.name)}</span><span class="muted">Still to accept: ${esc(lacks(m))}</span></button>${wa(m.cell, '') ? `<a class="mini" href="${esc(wa(m.cell, msg(m)))}" target="_blank" rel="noopener">Remind</a>` : ''}</div>`).join('') : empty('Everyone has accepted.')}</section>`);
}
export function noticeView() {
  const n = S.soc.notice;
  view(`<section>${back()}<h1>Notice to members</h1><div class="card"><p>A short message on every member’s home page, for example a meeting date or a reminder. Keep it short and friendly.</p>
    ${n ? `<div class="ntc"><b>Showing now</b><p style="margin:4px 0">${esc(n.text)}</p><span class="muted">${esc(n.by || '')} · ${esc(fmtWhen(n.at))}</span></div>` : '<p class="muted">No notice is showing.</p>'}
    <label for="nt-t">Notice</label><textarea id="nt-t" rows="4" maxlength="400" placeholder="e.g. Members meeting on Sunday 30 November at 14:00 at the community hall.">${esc(n ? n.text : '')}</textarea>
    <p class="muted" id="nt-c"></p><button class="btn" type="button" id="nt-go">Show to members</button>${n ? '<button class="btn bad" type="button" id="nt-rm">Remove the notice</button>' : ''}</div></section>`);
  const cnt = () => { $('nt-c').textContent = `${$('nt-t').value.length} of 400 characters`; }; $('nt-t').oninput = cnt; cnt();
  const save = (text, msg) => run('adminSetNotice', { text }, 'Saving…').then(() => { S.soc.notice = text ? { text, at: new Date(), by: S.me.name } : null; toast(msg); noticeView(); }, (e) => toast(e.message));
  $('nt-go').onclick = () => { if ($('nt-t').value.trim()) save($('nt-t').value.trim(), 'Members now see this notice.'); };
  if ($('nt-rm')) $('nt-rm').onclick = (ev) => twoStep(ev.target, () => save('', 'Notice removed.'));
}
/** How-to videos for admins (made from made-up data: tests/demos/record.cjs). The member videos are on the member site. */
const HOW = [['a-payment', 'Check a payment', 31], ['a-slip', 'Record a proof from WhatsApp', 75], ['a-slip-save', 'Record a proof on Samsung or Huawei', 68],
  ['a-doubles', 'Undo a payment recorded twice', 71], ['a-cash', 'Record cash given to an admin', 33], ['a-family', 'Approve a family change', 23], ['a-code', 'Send a member a new code', 29], ['a-payout', 'Pay a family', 33]];
export function howView() {
  const site = S.soc.memberUrl || '';
  view(`<section>${back()}<h1>How-to videos</h1><p class="muted">Short videos of the main tasks, with a voice and captions. Tap one to watch. The people and amounts are made up.</p>
    <div class="howlist">${HOW.map(([f, title, sec]) => `<details class="how"><summary><b>${esc(title)}</b><span class="muted">${sec} s</span></summary>
      <video controls playsinline preload="none" width="360" height="720"><source src="how/${f}.mp4" type="video/mp4"></video></details>`).join('')}</div>
    <div class="card"><h2>Videos for members</h2><p>Join, sign in, pay, add family and report a death. Members find them on the member site under "How-to videos". Send a member the link when they are stuck.</p>
    ${site ? `<a class="btn alt" href="${esc(site)}" target="_blank" rel="noopener">Open the member site</a>` : ''}</div></section>`);
  document.querySelectorAll('details.how').forEach((d) => { d.ontoggle = () => { const v = d.querySelector('video'); if (d.open) { document.querySelectorAll('details.how[open]').forEach((o) => { if (o !== d) o.open = false; }); v.play().catch(() => {}); } else v.pause(); }; });
}

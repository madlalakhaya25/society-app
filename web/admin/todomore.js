// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.26.0 (the owner's list of 19 Dec 2026): the four new To do lists and the member page's new parts. Full admins only.
//   Remind today            members who still owe on day 3 or 4 of a contribution: each Remind opens WhatsApp with the message
//                           (shell.js callRemindMsg) and ticks it (adminMarkReminded); "Remind all" goes through them one by one
//   Extra days              extra days on one contribution (2.34.0: given at once by one full admin on the member's page; an ask
//                           from before 2.34.0 any full admin gives or refuses, the one who asked included)
//   Who pays for whom       Claude's suggestions for the payer register; one full admin confirms (one tap) or rejects each
//   Warnings from Claude    linked accounts, paid late twice (60 days), a death soon after a hold
// 2.34.0 (the owner's trim of 19 Dec 2026): extra days and who pays for whom are parts of To do > Confirm with one tap (todo.js).
// Claude's warnings are no longer in To do: the member's page shows them, read only.
// Claude only suggests; everything here is a person's decision, and the server checks each one again.
import { esc, R, fmtWhen, wa } from './format.js';
import { S, $, full, sp } from './state.js';
import { run, toast, loadExtras, callRemindMsg, empty } from './shell.js';
import { remindQueue } from './members.js';
import { askText } from './todoitems.js';
import { renderTodo } from './todo.js';
import { linkCard, remindLine, extraCard, flagLine, flagSaidRead, payerName } from './flags.js';
import { db, collection, query, where, getDocs } from './backend.js';

const more = () => (S.extra && S.extra.more) || { remind: [], extra: [], payerLinks: [] };
/** The member as callRemindMsg wants them: { n, bp, hold }. */
const who = (r) => ({ n: r.n, bp: r.bp, hold: false });
const msgFor = (r) => callRemindMsg(r.call, who(r), r.owesCalls.length > 1 ? r.owesCalls : null);
/** Reload the extra lists and draw the list again. */
async function again() { try { await loadExtras(true); } catch (e) { toast(e.message, 'err'); } if ($('todolist')) renderTodo(); }

/** The list for one of the parts (remind, extra, payerlinks), or null for another. */
export function moreHtml(tab) {
  const m = more();
  if (tab === 'remind') {
    if (!m.remind.length) return empty('Nobody to remind today.');
    const left = m.remind.filter((r) => !r.reminded);
    return `<p class="muted">Members who still owe a contribution on day 3 or 4 after it opened. On day 5 their family's support goes on hold. Each Remind opens WhatsApp with the message written for you; the app cannot send WhatsApp on its own.</p>
      ${left.length ? `<div class="row tools"><button class="btn" type="button" id="rt-all">Remind all ${left.length} on WhatsApp</button></div>` : ''}<div class="card">${m.remind.map((r) => remindLine(r, wa(r.c, msgFor(r)))).join('')}</div>`;
  }
  if (tab === 'extra') return (m.extra || []).length ? m.extra.map((a, i) => extraCard(a, i)).join('') : empty();
  if (tab === 'payerlinks') return (m.payerLinks || []).length ? `<p class="muted">Claude suggests these only after a payment is confirmed: from its bank line or slip, for the member the money was confirmed for (never the BP number in the reference). Confirm the ones that are right: the payer register then knows who pays for whom, and warns when a reference names a different member. A suggestion is taken back if its payment is undone.</p>${m.payerLinks.map(linkCard).join('')}` : empty();
  return null;
}

/** Wire the buttons of the lists. */
export function moreWire(box, tab) {
  const m = more();
  if (tab === 'remind' && $('rt-all')) $('rt-all').onclick = () => remindQueue(m.remind.filter((r) => !r.reminded && wa(r.c, '')).map((r) => ({ ...who(r), s: r.s, c: r.c, r })), (e) => msgFor(e.r),
    (e) => run('adminMarkReminded', { callId: e.r.callId, bp: e.r.bp }, false).then(() => { e.r.reminded = true; }, () => {}));
  box.querySelectorAll('[data-xtra]').forEach((b) => { b.onclick = async () => {
    const a = m.extra[Number(b.dataset.xtra)]; if (!a) return;
    const give = b.dataset.d === 'give';
    // 2.34.0: one tap to give it (any full admin); refusing asks why, as before.
    const note = give ? '' : await askText(`Refuse extra time for ${a.bp}?`, { label: 'Why? (kept in the activity log)', ok: 'Refuse', required: false });
    if (note === null) return;
    run('adminExtraTime', { op: give ? 'give' : 'refuse', id: a.id, note }, 'Saving…').then(() => { toast(give ? `Extra time given: no hold for ${a.callId} until ${fmtWhen(a.until)}.` : 'Saved.'); again(); }, (e) => toast(e.message, 'err'));
  }; });
  box.querySelectorAll('[data-plink]').forEach((b) => { b.onclick = async () => {
    const s = m.payerLinks[Number(b.dataset.plink)]; if (!s) return;
    const ok = b.dataset.d === 'confirm';
    // 2.34.0: one tap to confirm (the card already says who pays for whom); "Not this member" asks why, as before.
    const note = ok ? '' : await askText(`${payerName(s.payer)} does not pay for ${s.bp}?`, { label: 'Why? (optional)', ok: 'Not this member', required: false });
    if (note === null) return;
    run('adminPayerDecide', { key: s.key, decision: ok ? 'confirm' : 'reject', note }, 'Saving…').then((r) => { toast(ok ? `Saved: ${r.id} pays for ${s.bp}.` : 'Saved: it will not be suggested again.'); again(); }, (e) => toast(e.message, 'err'));
  }; });
}

/* ---------- the member page (full admins): Paid by, Claude's warnings, extra time ---------- */

/** The member page's new parts: "Paid by" (the payer register), Claude's warnings about the member and extra time on an open contribution. */
export async function memberMore(bp, m, box) {
  if (!full() || !box) return;
  const [payers, flags, asks, calls] = await Promise.all([
    run('adminPayers', { bp }, false).catch(() => null), run('adminFlags', { bp }, false).catch(() => null), run('adminExtraTime', { op: 'list', bp }, false).catch(() => null),
    getDocs(query(collection(db, sp() + '/calls'), where('open', '==', true))).then((r) => r.docs.map((d) => ({ id: d.id, ...d.data() })), () => []),
  ]);
  const paidBy = payers ? payers.payers : [], waitingLinks = payers ? payers.suggestions : [];
  const fl = flags ? flags.flags : [];
  const owe = calls.filter((c) => m.status === 'active' && !(m.calls || {})[c.id]).sort((a, b) => (a.id < b.id ? -1 : 1));
  const set = (asks && asks.settings) || { on: true, maxDays: 3 }, mine = (asks && asks.asks) || [];
  const given = Object.entries(m.extra || {});
  box.innerHTML = `<h2 class="sec">Paid by</h2><div class="card">${paidBy.length ? paidBy.map((p) => `<div class="urow"><span><b>${esc(p.id)}</b> · ${esc(p.label)}<br><span class="muted">Pays for ${esc(p.pays.join(', '))}${p.recent.length ? ` · last: ${esc(p.recent.map((x) => `${x.no} ${R(x.amount)}`).join(', '))}` : ''}</span></span></div>`).join('') : '<p class="muted">No payer in the register yet.</p>'}
      ${waitingLinks.length ? `<p class="muted">${waitingLinks.length} payer ${waitingLinks.length === 1 ? 'link waits' : 'links wait'} in More, Other tasks (Confirm with one tap, Who pays for whom).</p>` : ''}<button class="btn alt" type="button" data-go="payers">Payers</button></div>
    ${fl.length ? `<h2 class="sec">Warnings from Claude (${fl.length})</h2><div class="card">${fl.map((f) => `<p>${esc(flagLine(f, bp))}${flagSaidRead(f) ? `<br><span class="muted">${esc(flagSaidRead(f))}</span>` : ''}</p>`).join('')}<p class="muted">For admins only, to read. A warning stops nothing and decides nothing.</p></div>` : ''}
    <details class="card fold"><summary><h2>Extra time${given.length ? ` <span class="muted">· ${given.length}</span>` : ''}</h2></summary>
      ${given.map(([id, x]) => `<p class="msg ok">${esc(id)}: no hold until ${esc(fmtWhen(x.until))} (${x.days} ${x.days === 1 ? 'day' : 'days'}, ${esc(x.reason || '')}; asked by ${esc(x.askedBy || '')}, given by ${esc(x.givenBy || '')}).</p>`).join('')}
      ${mine.filter((a) => a.status === 'asked').map((a) => `<p class="msg warn">${esc(a.callId)}: ${a.days} extra ${a.days === 1 ? 'day' : 'days'} asked by ${esc(a.askedBy)} before this update, waiting in More, Other tasks (Confirm with one tap).</p>`).join('')}
      ${!set.on ? '<p class="muted">Extra time is switched off (a super admin can switch it on in More, Society settings).</p>'
        : owe.length && !m.onHold ? `<p class="muted">Give extra days to pay one open contribution, before its due time, once per contribution. At most ${set.maxDays} ${set.maxDays === 1 ? 'day' : 'days'}. It is given at once and kept in the activity log with your reason. No hold for it until the new time; after that the normal hold applies.</p>
          <label for="xt-c">Contribution</label><select id="xt-c">${owe.map((c) => `<option value="${esc(c.id)}">${esc(c.id)} · due ${esc(fmtWhen(c.due))}</option>`).join('')}</select>
          <label for="xt-d">Extra days</label><select id="xt-d">${Array.from({ length: set.maxDays }, (_, i) => `<option value="${i + 1}">${i + 1}</option>`).join('')}</select>
          <label for="xt-r">Why</label><input id="xt-r" maxlength="160" autocomplete="off" placeholder="e.g. Paid on Friday when she gets paid"><button class="btn" type="button" id="xt-go">Give extra time</button>`
          : `<p class="muted">${m.onHold ? 'On hold: extra time is only before the due time.' : 'Nothing open to pay.'}</p>`}
    </details>`;
  const go = $('xt-go');
  if (go) go.onclick = () => run('adminExtraTime', { op: 'ask', bp, callId: $('xt-c').value, days: Number($('xt-d').value), reason: $('xt-r').value }, 'Saving…')
    .then((r) => { toast(`Extra time given: no hold for it until ${fmtWhen(r.until)}.`); memberMore(bp, m, box); }, (e) => toast(e.message, 'err'));
}


// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// The checks that were warnings on Home (2.2) and, since 2.10.0, sit in To do: a waiting change to the admins or payout
// approvers (guard.js on the server; at the top of To do), payments confirmed but not found on a saved bank statement (the
// "Not found in the bank" list), members who may be the same person and people on two family lists (parts of "Possible
// doubles"), payouts through an admin with no proof after 7 days (the "Family payment proof" list, and at the top of Money),
// and death certificates due to be deleted (a line under the To do rows).
import { db, doc, getDoc } from './backend.js';
import { esc, R } from './format.js';
import { S, $, sp, full } from './state.js';
import { run, toast, loadExtras } from './shell.js';
import { askText } from './todoitems.js';
import { renderTodo } from './todo.js';

const SHOW_MS = 14 * 864e5;
const when = (ms) => new Date(ms).toLocaleString('en-ZA', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** The waiting change (with Confirm and Stop), or a change made in the last 14 days. */
export function guardHtml() {
  const c = S.soc.pendingChange, done = S.soc.recentChange;
  if (c) {
    const what = c.kind === 'admin' ? `make <b>${esc(c.admin.name)}</b> (${esc(c.admin.email)}) a ${esc(c.admin.role)} admin` : `change who approves payouts to <b>${esc(c.approvers.map((a) => a.name).join(', '))}</b>`;
    const canConfirm = S.me.owner && c.byEmail !== S.me.email;
    return `<div class="card warnbox" role="alert"><h2>⚠ A change is waiting</h2><p>${esc(c.by)} asked to ${what}. It takes effect on <b>${esc(when(c.applyAtMs))}</b> unless an admin stops it${(S.soc.owners || []).length > 1 ? ', or another owner confirms it sooner' : ''}.</p>
      <p class="muted">Payouts are paused until then. If you did not expect this, stop it and phone ${esc(c.by)}.</p>
      ${full() ? `<button class="btn bad" type="button" id="gc-stop">Stop this change</button>` : ''}${canConfirm ? `<button class="btn alt" type="button" id="gc-ok">I agree: make it now</button>` : ''}</div>`;
  }
  if (done && Date.now() - Number(done.atMs || 0) < SHOW_MS) return `<div class="card"><p class="muted" style="margin:0">Admins and payouts, ${esc(when(done.atMs))}: ${esc(done.text)}</p></div>`;
  return '';
}
export function wireGuard(again) {
  const c = S.soc.pendingChange; if (!c) return;
  const act = (fn, msg) => run(fn, { id: c.id }, 'Saving…').then(() => { toast(msg); return again(); }, (e) => toast(e.message));
  if ($('gc-stop')) $('gc-stop').onclick = () => act('adminStopChange', 'Stopped. Nothing changed.');
  if ($('gc-ok')) $('gc-ok').onclick = () => act('adminConfirmChange', 'Done: the change is made.');
}
/** Read the society again (a change may have been asked for or made on another phone). */
export async function reloadSociety() {
  try { S.soc = (await getDoc(doc(db, sp()))).data() || S.soc; } catch { /* keep what we have */ }
}

/** "Not found in the bank": payments confirmed, but missing on a saved bank statement that covers the day they were paid. */
export function notSeenHtml(a) {
  const list = (a && a.notSeen) || [], by = (a && a.notSeenBy) || [];
  if (!list.length) return '';
  return `<p class="muted">A saved bank statement covers the day these were paid, but they were not found on it. Check each proof again, and the bank statement.</p>
    ${by.length ? `<p>Confirmed by: ${by.map((x) => `${esc(x.name)} (${x.count})`).join(', ')}</p>` : ''}
    <div class="card">${list.slice(0, 30).map((x) => `<p><button class="link inl" type="button" data-bp="${esc(x.bp)}">${esc(x.no)} · ${esc(x.bp)}</button> · ${R(x.amount)} · paid ${esc(x.paidOn)}${x.by ? ` · confirmed by ${esc(x.by)}` : ''}</p>`).join('')}</div>
    ${list.length > 30 ? `<p class="muted">Showing 30 of ${list.length}.</p>` : ''}`;
}
/** Main members who may be the same person (same ID number, or the same names). One person should have one membership. */
export function sameHtml(same) {
  return `<p class="muted">One person should have one membership. Check, then mark the pair "Not the same" or speak to the member.</p>
    <div class="card">${same.slice(0, 30).map((x, i) => `<div class="urow"><span><button class="link inl" type="button" data-bp="${esc(x.a)}">${esc(x.a)} ${esc(x.an)}</button> and <button class="link inl" type="button" data-bp="${esc(x.b)}">${esc(x.b)} ${esc(x.bn)}</button> · ${esc(x.why)}</span><button class="mini alt" type="button" data-notsame="${i}">Not the same</button></div>`).join('')}</div>`;
}
/** People listed twice: the same name on two family lists, or twice on one (was "Listed twice" in More). */
export function listedHtml(r) {
  const who = (x) => `<b>${esc(x.name)}</b><br><span class="muted">${x.personId === 'main' ? 'Main member' : esc(x.relationship || 'Family')} · ${esc(x.bp)} · ${esc(x.member)}</span>`;
  return `<p class="muted">The same name on two family lists, or twice on one. Check with the members, then mark "Not the same" or remove the extra entry.</p>
    ${r.pairs.map((p) => `<div class="card dup"><div class="dupp"><span class="dupn">1</span><p>${who(p.a)}</p></div><div class="dupp"><span class="dupn">2</span><p>${who(p.b)}</p></div>
      <div class="dupact"><button class="btn alt" type="button" data-nd="${esc(p.key)}">Not the same person</button>
      ${full() ? [p.a, p.b].filter((x) => x.personId !== 'main').map((x) => `<button class="btn bad" type="button" data-rmdup="${esc(x.bp)}|${esc(x.personId)}">Remove from ${esc(x.bp)}</button>`).join('') : ''}</div></div>`).join('')}
    ${r.total > r.pairs.length ? `<p class="muted">Showing ${r.pairs.length} of ${r.total}.</p>` : ''}`;
}
/** Payouts made through an admin with no proof, 7 days on, that the family received the money. */
export function onwardHtml(a) {
  const list = (a && a.onward) || [];
  if (!list.length) return '';
  return `<p class="muted">The family was paid through an admin. Ask that admin for the proof that the family received it, then add it on the contribution in Money.</p>
    <div class="card">${list.map((x) => `<p>${esc(x.no)}: paid through ${esc(x.via)} on ${esc(x.paidAt)}${x.amount ? ` (${R(x.amount)})` : ''}. Ask ${esc(x.via)} for the proof that the family received it.</p>`).join('')}</div>
    <button class="btn" type="button" data-go="calls">Add the proof in Money</button>`;
}
/** The same, as a warning at the top of Money. */
export function onwardBox(a) {
  const list = (a && a.onward) || [];
  return list.length ? `<div class="card warnbox"><h2>⚠ Proof the family was paid is missing</h2>${list.map((x) => `<p>${esc(x.no)}: paid through ${esc(x.via)} on ${esc(x.paidAt)}${x.amount ? ` (${R(x.amount)})` : ''}. Ask ${esc(x.via)} for the proof that the family received it.</p>`).join('')}</div>` : '';
}
/** Death certificates deleted tonight (the owner's setting in Admins): a line under the To do rows, not a job. */
export function certsNote(a) {
  const c = (a && a.certs) || {};
  return c.months && c.due ? `<p class="muted">${c.due} death certificate${c.due === 1 ? '' : 's'} will be deleted tonight (${c.months} months after the family was paid).</p>` : '';
}

/* ---------- what admins do on those lists (the one click handler in app.js calls these) ---------- */
const again = () => loadExtras(true).then(renderTodo);
/** Two main members are not the same person: not shown again. */
export function notSamePerson(i) {
  const x = ((S.extra && S.extra.alerts) || {}).same?.[i]; if (!x) return;
  run('adminNotSamePerson', { a: x.a, b: x.b }, 'Saving…').then(() => { toast('Saved: not the same person.'); return again(); }, (e) => toast(e.message));
}
/** Two people on family lists are not the same person: not shown again. */
export function notDuplicate(key) {
  run('adminNotDuplicate', { key }, 'Saving…').then(() => { toast('Saved: not the same person.'); return again(); }, (e) => toast(e.message));
}
/** Remove the extra entry of a person listed twice (full admins; the reason is kept in the activity log). */
export async function removeListed(v) {
  const [bp, personId] = String(v).split('|');
  const reason = await askText('Remove this person', { label: 'Why? (kept in the activity log)', value: 'Listed twice', ok: 'Remove', danger: true }); if (!reason) return;
  run('adminFamily', { bp, op: 'remove', personId, reason }, 'Removing…').then(() => { toast('Removed'); return again(); }, (e) => toast(e.message));
}

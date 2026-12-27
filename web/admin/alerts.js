// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// The checks that were warnings on Home (2.2) and, since 2.10.0, sit in To do: a waiting change to the admins or payout
// approvers (guard.js on the server; at the top of To do), members who may be the same person and people on two family
// lists (parts of "Possible doubles"), payouts through an admin with no proof after 7 days (the "Family payment proof" list,
// and at the top of Money), and death certificates due to be deleted (a line under the To do rows). Payments confirmed but not
// found on a saved statement were a list here until 2.11.2: a confirmed payment is now taken as received.
import { db, doc, getDoc } from './backend.js';
import { esc, R, fmtWhen, fmtDate } from './format.js';
import { S, $, sp, full } from './state.js';
import { run, toast, loadExtras, loadTodo } from './shell.js';
import { askText, askSure, askChoice } from './todoitems.js';
import { icon } from './ui.js';
import { DEPUTY_MAY } from './adminux.js';
import { renderTodo } from './todo.js';

const SHOW_MS = 14 * 864e5;
const when = (ms) => fmtWhen(ms);

/** The waiting change (with Confirm and Stop), or a change made in the last 14 days. */
export function guardHtml() {
  const c = S.soc.pendingChange, done = S.soc.recentChange;
  if (c) {
    const deputy = c.kind === 'deputy'; // 2.103.0: gives no say over a family's money, so payouts go on (guard.js pausesPayouts)
    const what = deputy ? `make <b>${esc(c.admin.name)}</b> (${esc(c.admin.email)}) a deputy: ${DEPUTY_MAY}` : c.kind === 'admin' ? `make <b>${esc(c.admin.name)}</b> (${esc(c.admin.email)}) a ${esc(c.admin.role)} admin` : `change who approves payouts to <b>${esc(c.approvers.map((a) => a.name).join(', '))}</b>`;
    const canConfirm = S.me.owner && c.byEmail !== S.me.email;
    return `<div class="card warnbox" role="alert"><h2 class="hic">${icon('warn')}A change is waiting</h2><p>${esc(c.by)} asked to ${what}. It takes effect on <b>${esc(when(c.applyAtMs))}</b> unless an admin stops it${(S.soc.owners || []).length > 1 ? ', or another owner confirms it sooner' : ''}.</p>
      <p class="muted">${deputy ? 'Paying families goes on as normal.' : 'Payouts are paused until then.'} If you did not expect this, stop it and phone ${esc(c.by)}.</p>
      ${full() ? `<button class="btn bad" type="button" id="gc-stop">Stop this change</button>` : ''}${canConfirm ? `<button class="btn alt" type="button" id="gc-ok">I agree: make it now</button>` : ''}</div>`;
  }
  if (done && Date.now() - Number(done.atMs || 0) < SHOW_MS) return `<div class="card"><p class="muted" style="margin:0">Admins and payouts, ${esc(when(done.atMs))}: ${esc(done.text)}</p></div>`;
  return '';
}
export function wireGuard(again) {
  const c = S.soc.pendingChange; if (!c) return;
  const act = (fn, msg) => run(fn, { id: c.id }, 'Saving…').then(() => { toast(msg, 'done'); return again(); }, (e) => toast(e));
  if ($('gc-stop')) $('gc-stop').onclick = () => act('adminStopChange', 'Stopped. Nothing changed.');
  if ($('gc-ok')) $('gc-ok').onclick = () => act('adminConfirmChange', 'Done: the change is made.');
}
/** Read the society again (a change may have been asked for or made on another phone). */
/** ifOlder (2.78.0): only when it was read longer ago than this; signing in has just read it (S.socAt, app.js activate). */
export async function reloadSociety(ifOlder = 0) {
  if (ifOlder && S.socAt && Date.now() - S.socAt < ifOlder) return;
  try { S.soc = (await getDoc(doc(db, sp()))).data() || S.soc; S.socAt = Date.now(); } catch { /* keep what we have */ }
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
/**
 * Listed twice on one family list (2.19.0): the next of kin, and the same person again as a dependant. The owner's decision of 10
 * December 2026: the next of kin is covered too, so one entry is enough. Both entries side by side (role, relationship, date added);
 * a relationship that differs is red, to look at before merging. Full admins: "Merge: keep the next of kin" sends it to a
 * different full admin (Family changes). t: adminDuplicates twice.
 */
export function twiceHtml(t) {
  const side = (pair, nok) => {
    const x = nok ? pair.nok : pair.dep, other = nok ? pair.dep : pair.nok, keep = nok;
    const earlier = !nok && x.addedAt && (!other.addedAt || x.addedAt < other.addedAt);
    return `<div class="twp${keep ? ' keep' : ''}"><p class="twh">${keep ? 'Keep' : 'Remove'}</p><p><b>${esc(x.name)}</b></p>
      <p class="muted">${nok ? 'Next of kin · covered' : 'Dependant'}</p>
      <p class="${pair.sameRel ? 'muted' : 'twbad'}">${esc(x.relationship || 'No relationship')}</p>
      <p class="muted">Added ${esc(fmtDate(x.addedAt) || '(no date)')}${earlier ? '<br><b>Earlier: this date is kept</b>' : ''}</p></div>`;
  };
  return `<p class="muted">The same person is on one family list twice: as the next of kin and again as a dependant. The next of kin is covered too, so one entry is enough. Merging keeps the next of kin (its cellphone and the earlier date added) and removes the dependant entry. A different full admin approves it in Family changes.</p>
    ${t.map((x, i) => `<div class="card dup"><h3 class="twt"><button class="link inl" type="button" data-bp="${esc(x.bp)}">${esc(x.bp)} ${esc(x.member)}</button></h3>
      <div class="tw">${side(x, true)}${side(x, false)}</div>
      ${x.sameRel ? '' : `<p class="msg err">The relationships differ: ${esc(x.nok.relationship || 'none')} and ${esc(x.dep.relationship || 'none')}. Look before merging: you choose the right one.</p>`}
      ${x.block ? `<p class="msg err">Cannot be merged: ${esc(x.block)}</p>` : ''}
      ${x.waiting ? `<p class="msg ok">${esc(x.waiting)} asked to merge them. Waiting for a different full admin (To do, Family changes).</p>` : ''}
      <div class="dupact">${full() && !x.block && !x.waiting ? `<button class="btn" type="button" data-merge="${i}">Merge: keep the next of kin</button>` : ''}<button class="btn alt" type="button" data-nd="${esc(x.key)}">Not the same person</button></div></div>`).join('')}`;
}
/** Payouts made through an admin with no proof, 7 days on, that the family received the money. */
export function onwardHtml(a) {
  const list = (a && a.onward) || [];
  if (!list.length) return '';
  return `<p class="muted">The family was paid through an admin. Ask that admin for the proof that the family received it, then add it on the contribution in Money.</p>
    <div class="card">${list.map((x) => `<p>${esc(x.no)}${x.part ? (x.final ? ' (final part)' : ` (part ${x.part})`) : ''}: paid through ${esc(x.via)} on ${esc(fmtDate(x.paidAt) || x.paidAt)}${x.amount ? ` (${R(x.amount)})` : ''}. Ask ${esc(x.via)} for the proof that the family received it.</p>`).join('')}</div>
    <button class="btn" type="button" data-go="calls">Add the proof in Money</button>`;
}
/** The same, as a warning at the top of Money. */
export function onwardBox(a) {
  const list = (a && a.onward) || [];
  return list.length ? `<div class="card warnbox"><h2 class="hic">${icon('warn')}Proof the family was paid is missing</h2>${list.map((x) => `<p>${esc(x.no)}: paid through ${esc(x.via)} on ${esc(fmtDate(x.paidAt) || x.paidAt)}${x.amount ? ` (${R(x.amount)})` : ''}. Ask ${esc(x.via)} for the proof that the family received it.</p>`).join('')}</div>` : '';
}
/** Death certificates deleted tonight (the owner's setting in Admins): a line under the To do rows, not a job. */
export function certsNote(a) {
  const c = (a && a.certs) || {};
  return c.months && c.due ? `<p class="muted">${c.due} death certificate${c.due === 1 ? '' : 's'} will be deleted tonight (${c.months} months after the family was paid or the request was not accepted).</p>` : '';
}

/* ---------- what admins do on those lists (the one click handler in app.js calls these) ---------- */
const again = () => loadExtras(true).then(renderTodo);
/** Two main members are not the same person: not shown again. */
export function notSamePerson(i) {
  const x = ((S.extra && S.extra.alerts) || {}).same?.[i]; if (!x) return;
  run('adminNotSamePerson', { a: x.a, b: x.b }, 'Saving…').then(() => { toast('Saved: not the same person.', 'done'); return again(); }, (e) => toast(e));
}
/** Two people on family lists are not the same person: not shown again. */
export function notDuplicate(key) {
  run('adminNotDuplicate', { key }, 'Saving…').then(() => { toast('Saved: not the same person.', 'done'); return again(); }, (e) => toast(e));
}
/** "Merge: keep the next of kin" (2.19.0): asks once (and which relationship is right when they differ), then a different full admin approves. */
export async function mergeTwice(i) {
  const x = ((S.extra && S.extra.dups) || {}).twice?.[i]; if (!x) return;
  let relationship = x.nok.relationship || '';
  if (!x.sameRel) {
    relationship = await askChoice(`${x.nok.name}: which relationship is right?`, [[x.nok.relationship || '', `${x.nok.relationship || 'None'} (as next of kin)`], [x.dep.relationship || '', `${x.dep.relationship || 'None'} (as dependant)`]], 'Merge: keep the next of kin');
    if (relationship == null) return;
  } else if (!(await askSure(`Merge ${x.nok.name}? The next of kin stays; the dependant entry is removed once a different full admin approves.`, 'Merge: keep the next of kin'))) return;
  run('adminFamily', { bp: x.bp, op: 'merge', keepId: x.nok.id, personId: x.dep.id, relationship }, 'Sending…').then((r) => { toast(r.note || 'Sent for a different full admin.', 'sent'); return loadTodo().then(() => loadExtras(true)).then(() => renderTodo()); /* one after the other (2.63.1) */ }, (e) => toast(e));
}
/** Remove the extra entry of a person listed twice (full admins; the reason is kept in the activity log). */
export async function removeListed(v) {
  const [bp, personId] = String(v).split('|');
  const reason = await askText('Remove this person', { label: 'Why? (kept in the activity log)', value: 'Listed twice', reasons: 'remove', ok: 'Remove', danger: true }); if (!reason) return;
  run('adminFamily', { bp, op: 'remove', personId, reason }, 'Removing…').then(() => { toast('Removed', 'done'); return again(); }, (e) => toast(e));
}

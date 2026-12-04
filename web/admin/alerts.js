// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Home warnings (2.2): a waiting change to the admins or payout approvers (guard.js on the server), payments confirmed but
// not found on a saved bank statement, members who may be the same person, payouts through an admin with no proof yet,
// and death certificates due to be deleted. Also "Next thing": one button that walks through everything waiting in To do.
import { db, doc, getDoc } from './backend.js';
import { esc, R } from './format.js';
import { S, $, sp, full } from './state.js';
import { run, toast } from './shell.js';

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

/** The warnings from the server (full admins). */
export function alertsHtml(a) {
  if (!a) return '';
  a.notSeen = a.notSeen || []; a.notSeenBy = a.notSeenBy || []; a.same = a.same || []; a.onward = a.onward || []; a.certs = a.certs || {};
  const parts = [];
  if (a.notSeen.length) {
    parts.push(`<details class="card fold"><summary><h2>⚠ Confirmed, not found in the bank <span class="chip warn">${a.notSeen.length}</span></h2></summary>
      <p class="muted">A saved bank statement covers the day these were paid, but they were not found on it. Check each proof again.</p>
      ${a.notSeenBy.length ? `<p>Confirmed by: ${a.notSeenBy.map((x) => `${esc(x.name)} (${x.count})`).join(', ')}</p>` : ''}
      ${a.notSeen.slice(0, 30).map((x) => `<p><button class="link inl" type="button" data-bp="${esc(x.bp)}">${esc(x.no)} · ${esc(x.bp)}</button> · ${R(x.amount)} · paid ${esc(x.paidOn)}${x.by ? ` · confirmed by ${esc(x.by)}` : ''}</p>`).join('')}</details>`);
  }
  if (a.same.length) {
    parts.push(`<details class="card fold"><summary><h2>⚠ Possible same person <span class="chip warn">${a.same.length}</span></h2></summary>
      <p class="muted">One person should have one membership. Check, then mark the pair "Not the same" or speak to the member.</p>
      ${a.same.slice(0, 30).map((x, i) => `<div class="urow"><span><button class="link inl" type="button" data-bp="${esc(x.a)}">${esc(x.a)} ${esc(x.an)}</button> and <button class="link inl" type="button" data-bp="${esc(x.b)}">${esc(x.b)} ${esc(x.bn)}</button> · ${esc(x.why)}</span><button class="mini alt" type="button" data-notsame="${i}">Not the same</button></div>`).join('')}</details>`);
  }
  if (a.onward.length) {
    parts.push(`<div class="card warnbox"><h2>⚠ Proof the family was paid is missing</h2>${a.onward.map((x) => `<p>${esc(x.no)}: paid through ${esc(x.via)} on ${esc(x.paidAt)}${x.amount ? ` (${R(x.amount)})` : ''}. Ask ${esc(x.via)} for the proof that the family received it.</p>`).join('')}</div>`);
  }
  if (a.certs.months && a.certs.due) parts.push(`<div class="card"><p class="muted" style="margin:0">${a.certs.due} death certificate${a.certs.due === 1 ? '' : 's'} will be deleted tonight (${a.certs.months} months after the family was paid).</p></div>`);
  return parts.join('');
}
export function wireAlerts(a, again) {
  document.querySelectorAll('[data-notsame]').forEach((b) => { b.onclick = () => {
    const x = a.same[Number(b.dataset.notsame)]; if (!x) return;
    run('adminNotSamePerson', { a: x.a, b: x.b }, 'Saving…').then(() => { toast('Saved: not the same person.'); return again(); }, (e) => toast(e.message));
  }; });
}

/**
 * "Next thing": the first item waiting in To do, in the order money comes first (payments, then credit changes, possible
 * doubles, family changes, support requests and code requests). Returns the To do tab to open, or '' when nothing waits.
 */
export function nextTab(todo, isFull, codes = 0) {
  const t = todo || {};
  const order = [['payments', isFull], ['credits', isFull], ['doubles', isFull], ['approvals', true], ['requests', true], ['codes', isFull]];
  const hit = order.find(([k, ok]) => ok && (k === 'codes' ? codes : (t[k] || []).length));
  return hit ? hit[0] : '';
}

// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.26.0: the payer register (full admins; 2.32.0: opened from To do (2.34.0: Confirm with one tap) and from a member's page). Who pays for which
// member: a bank account (bank and last digits), the name the bank or the slip shows, and the references it uses. Claude suggests
// links (To do > Confirm with one tap > Who pays for whom); an admin confirms each, and can add a payer, change how it is recognised,
// add a member to it or take one off (asked twice, with a reason).
// Also the extra-time settings, on Society settings (super admins, super.js). 2.32.0: the one-off payer register backfill button
// is gone (it was run once, on 19 Dec 2026); its server action stays for one more release.
// 2.59.0: "Learned from bank ties": the payer memory (what the app learned from ties two admins approved, used only to suggest likely
// ties), with Forget for a member it learned wrongly. Full admins only, as this page.
// 2.71.0: Forget and Take off are small red outlined buttons beside the member (were full-width), as on the money screens.
import { esc, R, fmtDate } from './format.js';
import { S, $, superAdmin } from './state.js';
import { view, backMoney, loading, run, toast, twoStep, empty } from './shell.js';
import { askText } from './todoitems.js';
import { fromText } from './flags.js';

let ALL = null; // the register as last loaded (payers and waiting suggestions)

const BANK_LIST = ['', 'ABSA', 'FNB', 'Capitec', 'Nedbank', 'Standard Bank', 'TymeBank', 'Discovery', 'African Bank', 'Investec', 'Old Mutual', 'Postbank', 'Bidvest'];
const bankSelect = (id, v = '') => `<select id="${id}">${BANK_LIST.map((b) => `<option value="${esc(b)}"${b === v ? ' selected' : ''}>${esc(b || 'Bank not known')}</option>`).join('')}</select>`;
const fits = (p, q) => !q || [p.id, p.label, ...(p.pays || []), ...(p.names || []), ...(p.refs || []), p.last4].join(' ').toUpperCase().includes(q);

export async function payersView() {
  view(`<section>${backMoney()}<h1>Who pays for whom</h1><p class="muted">Who pays for which member: the bank account, the name the bank or slip shows, and the reference. Claude suggests links in More, Confirm with one tap; an admin confirms each one.</p>
    <label for="py-q">Search (BP number, name, reference or last digits)</label><input id="py-q" autocomplete="off" placeholder="BP-0939">
    <div id="py-list">${loading()}</div>
    <details class="card fold" id="py-mem"><summary><h2>Learned from bank ties</h2></summary>
      <p class="muted">Payers the app has seen in bank ties you approved, and the members they paid for. It only uses them to suggest likely ties; two admins still decide. Wrong? Tap Forget.</p>
      <div id="py-memlist"></div></details>
    <details class="card fold"><summary><h2>Add a payer</h2></summary>
      <p class="muted">For a payer you know (for example a child who pays for a parent). Give a name, or the bank with the last digits of the account or a reference.</p>
      <label for="pa-bp">Pays for (member number)</label><input id="pa-bp" autocomplete="off" placeholder="BP-0939">
      <label for="pa-n">Name as the bank or slip shows it</label><input id="pa-n" autocomplete="off" maxlength="60">
      <label for="pa-b">Bank</label>${bankSelect('pa-b')}
      <label for="pa-l">Last 3 or 4 digits of the account (if shown)</label><input id="pa-l" inputmode="numeric" maxlength="4" autocomplete="off">
      <label for="pa-r">Reference they use (if any)</label><input id="pa-r" autocomplete="off" maxlength="60">
      <button class="btn" type="button" id="pa-go">Add the payer</button></details></section>`);
  S.cur = 'payers';
  $('py-q').oninput = () => paint();
  $('pa-go').onclick = () => run('adminPayerSave', { op: 'add', bp: $('pa-bp').value, payer: { name: $('pa-n').value, bank: $('pa-b').value, last4: $('pa-l').value, ref: $('pa-r').value } }, 'Saving…')
    .then((r) => { toast(`Added ${r.id}.`); payersView(); }, (e) => toast(e.message, 'err'));
  try { ALL = await run('adminPayers', {}, false); } catch (e) { ALL = null; toast(e.message, 'err'); }
  paint();
  $('py-mem').ontoggle = () => { if ($('py-mem').open && !$('py-memlist').innerHTML) memory(); };
}

/** 2.59.0: what the app learned from approved bank ties (loaded when the fold is opened), each member with Forget. */
export function memoryHtml(rows) {
  if (!rows.length) return empty('Nothing learned yet. The app learns when bank lines are tied to payments.');
  return rows.map((m, i) => `<div class="card"><p><b>${esc(m.text)}</b></p>${m.bps.map((x) => `<div class="urow"><span><b>${esc(x.bp)}</b><br><span class="muted">${x.n} ${x.n === 1 ? 'tie' : 'ties'} · last ${esc(fmtDate(x.last))}</span></span>
    <button class="mini alt bad" type="button" data-forget="${i}" data-bp="${esc(x.bp)}" aria-label="Forget ${esc(x.bp)} for this payer">Forget</button></div>`).join('')}</div>`).join('');
}
async function memory() {
  const box = $('py-memlist');
  box.innerHTML = loading();
  let r;
  try { r = await run('adminPayerMemory', {}, false); } catch (e) { box.innerHTML = `<p class="msg err">${esc(e.message)}</p>`; return; }
  box.innerHTML = memoryHtml(r.rows) + (r.more ? `<p class="muted">And ${r.more} more.</p>` : '');
  box.querySelectorAll('[data-forget]').forEach((b) => { b.onclick = () => {
    const m = r.rows[Number(b.dataset.forget)], bp = b.dataset.bp;
    twoStep(b, () => run('adminPayerForget', { key: m.key, bp }, 'Saving…').then(() => { toast(`Forgotten: ${bp}.`); memory(); }, (e) => toast(e.message, 'err')));
  }; });
}

function payerCard(p, i) {
  return `<details class="card fold" data-pi="${i}"><summary><h2>${esc(p.id)} · ${esc(p.label)}<br><span class="muted">Pays for ${esc((p.pays || []).join(', ') || 'nobody now')}</span></h2></summary>
    ${(p.links || []).map((l) => `<div class="urow"><span><b>${esc(l.bp)}</b><br><span class="muted">From ${esc(fromText(l.from || {}))}${l.suggestedBy ? ` · suggested by ${esc(l.suggestedBy)}` : ''} · confirmed by ${esc(l.confirmedBy || '?')}${l.confirmedAt ? ` ${esc(fmtDate(l.confirmedAt))}` : ''}</span></span><button class="mini alt bad" type="button" data-unlink="${i}" data-bp="${esc(l.bp)}">Take off</button></div>`).join('')}
    ${(p.recent || []).length ? `<p class="muted">Recent payments: ${esc(p.recent.map((x) => `${x.no} ${R(x.amount)} (${fmtDate(x.paidOn)})`).join(', '))}</p>` : ''}
    <p class="muted">Known by: ${esc([...(p.names || []), ...(p.refs || []).map((r) => `ref ${r}`)].join(' · ') || 'the account only')}</p>
    <label for="pl-bp${i}">Also pays for (member number)</label><input id="pl-bp${i}" autocomplete="off" placeholder="BP-0000"><button class="btn alt" type="button" data-link="${i}">Add the member</button>
    <details class="fold"><summary>Change how it is recognised</summary>
      <label for="pe-b${i}">Bank</label>${bankSelect('pe-b' + i, p.bank)}
      <label for="pe-l${i}">Last digits of the account</label><input id="pe-l${i}" inputmode="numeric" maxlength="4" value="${esc(p.last4 || '')}">
      <label for="pe-n${i}">Names (one per line)</label><textarea id="pe-n${i}" rows="2">${esc((p.names || []).join('\n'))}</textarea>
      <label for="pe-r${i}">References (one per line)</label><textarea id="pe-r${i}" rows="2">${esc((p.refs || []).join('\n'))}</textarea>
      <button class="btn alt" type="button" data-edit="${i}">Save changes</button></details></details>`;
}

function paint() {
  const box = $('py-list'); if (!box) return;
  if (!ALL) { box.innerHTML = '<p class="msg err">Could not load the register.</p>'; return; }
  const q = ($('py-q').value || '').trim().toUpperCase();
  const list = ALL.payers.filter((p) => fits(p, q));
  const waiting = (ALL.items || ALL.suggestions).length; // 2.36.0: payers to check, one per payer
  box.innerHTML = `${waiting ? `<p class="msg warn">${waiting} ${waiting === 1 ? 'payer waits' : 'payers wait'} to be checked. <button class="btn alt" type="button" data-go="todo" data-tab="payerlinks">Open</button></p>` : ''}
    <p class="muted">${ALL.payers.length} ${ALL.payers.length === 1 ? 'payer' : 'payers'} in the register${q ? `, ${list.length} shown` : ''}.</p>
    ${list.length ? list.map((p) => payerCard(p, ALL.payers.indexOf(p))).join('') : empty(q ? 'No payer matches.' : 'No payers yet.')}`;
  const P = (b, k) => ALL.payers[Number(b.dataset[k])];
  box.querySelectorAll('[data-link]').forEach((b) => { b.onclick = () => {
    const p = P(b, 'link'), i = b.dataset.link;
    run('adminPayerSave', { op: 'link', id: p.id, bp: $('pl-bp' + i).value }, 'Saving…').then(() => { toast('Saved'); payersView(); }, (e) => toast(e.message, 'err'));
  }; });
  box.querySelectorAll('[data-edit]').forEach((b) => { b.onclick = () => {
    const p = P(b, 'edit'), i = b.dataset.edit, lines = (id) => $(id).value.split('\n').map((x) => x.trim()).filter(Boolean);
    run('adminPayerSave', { op: 'edit', id: p.id, payer: { bank: $('pe-b' + i).value, last4: $('pe-l' + i).value, names: lines('pe-n' + i), refs: lines('pe-r' + i) } }, 'Saving…')
      .then(() => { toast('Saved'); payersView(); }, (e) => toast(e.message, 'err'));
  }; });
  // Taking a member off a payer: asked twice (twoStep), with the reason kept on the payer.
  box.querySelectorAll('[data-unlink]').forEach((b) => { b.onclick = (ev) => {
    ev.stopPropagation();
    const p = P(b, 'unlink'), bp = b.dataset.bp;
    twoStep(b, async () => {
      const why = await askText(`Take ${bp} off ${p.id}?`, { label: 'Why (kept with the payer)', reasons: 'unlink', ok: 'Take off', danger: true });
      if (!why) return;
      run('adminPayerSave', { op: 'unlink', id: p.id, bp, reason: why }, 'Saving…').then(() => { toast('Taken off'); payersView(); }, (e) => toast(e.message, 'err'));
    });
  }; });
}

/* ---------- Society settings (super admins, 2.32.0; was in Repair tools): extra time ---------- */

/** Extra time: on or off, and the most extra days a full admin may give (a different full admin confirms each). */
const extraState = (on, max) => (on ? `On, at most ${max} ${max === 1 ? 'day' : 'days'}` : 'Off');
export function extraTimeHtml() {
  if (!superAdmin()) return '';
  const x = (S.soc && S.soc.extraTime) || {}, on = x.on !== false, max = Number(x.maxDays) || 3;
  return `<details class="card fold" id="ss-extra"><summary><span class="fold-t"><h2>Extra time</h2><small class="muted">${extraState(on, max)}</small></span></summary>
    <label for="t-xon">Extra time</label><select id="t-xon"><option value="1"${on ? ' selected' : ''}>On</option><option value="0"${on ? '' : ' selected'}>Off</option></select>
    <label for="t-xmax">Most extra days</label><select id="t-xmax">${[1, 2, 3, 4, 5, 6, 7].map((n) => `<option value="${n}"${n === max ? ' selected' : ''}>${n}${n === 3 ? ' (as decided)' : ''}</option>`).join('')}</select>
    <button class="btn alt" type="button" id="t-xs">Save extra-time settings</button>
    <details><summary>How this works</summary><p>A full admin can give a member extra days on one open contribution, before its due time, once per contribution, with a reason. It is given at once. No hold for it during the extra days.</p></details></details>`;
}

export function extraTimeWire() {
  if ($('t-xs')) $('t-xs').onclick = () => run('adminSetExtraTime', { on: $('t-xon').value === '1', maxDays: Number($('t-xmax').value) }, 'Saving…')
    .then((r) => { S.soc.extraTime = r.settings; toast('Saved'); $('ss-extra').querySelector('summary small').textContent = extraState($('t-xon').value === '1', Number($('t-xmax').value)); }, (e) => toast(e.message, 'err'));
}

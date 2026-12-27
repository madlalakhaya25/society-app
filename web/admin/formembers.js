// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.91.2 (tidier screens): what members see that the admins set, as the first part of More > Society settings: the notice on every
// member's home page (any admin, as before), the help number for members who cannot sign in (full admins) and the loading picture of
// both sites (super admins). They were three screens of their own (More > Member notice, More > Help number, and a card in Colours and
// writing). Who may change each one is the same as before, and the server checks it again (adminSetNotice, adminSetHelpCell,
// adminSetLoader). A super admin sees them above the society's rules (super.js societyView); every other admin sees only these.
// 2.106.0 (WO-12c): Claude's proposals (the switch and the limits; full admins read them) is a part here too, claudeFold.
import { esc, fmtWhen } from './format.js';
import { $, S, full, superAdmin } from './state.js';
import { view, backMore, run, toast, twoStep } from './shell.js';
import { loaderPicker, setSocietyLoader, DEFAULT_LOADER } from './ui.js';

/** The parts this admin may change: [id, title, what it shows now]. */
function parts() {
  const n = S.soc.notice, cell = S.soc.helpCell;
  return [
    ['notice', 'Member notice', n ? 'Showing now' : 'No notice is showing'],
    full() && ['help', 'Help number', cell ? esc(cell) : 'Off: no WhatsApp button'],
    superAdmin() && ['loader', 'Loading picture', 'Both sites, while a page loads'],
  ].filter(Boolean);
}

/** The notice to members (was noticeView in more.js). */
function noticeBody() {
  const n = S.soc.notice;
  return `<p>A short message on every member’s home page, for example a meeting date or a reminder. Keep it short and friendly.</p>
    ${n ? `<div class="msg ntc"><b>Showing now</b><p style="margin:4px 0">${esc(n.text)}</p><span class="muted">${esc(n.by || '')} · ${esc(fmtWhen(n.at))}</span></div>` : '<p class="muted">No notice is showing.</p>'}
    <label for="nt-t">Notice</label><textarea id="nt-t" rows="4" maxlength="400" placeholder="e.g. Members meeting on Sunday 30 November at 14:00 at the community hall.">${esc(n ? n.text : '')}</textarea>
    <p class="muted" id="nt-c"></p><button class="btn" type="button" id="nt-go">Show to members</button>${n ? '<button class="btn bad" type="button" id="nt-rm">Remove the notice</button>' : ''}`;
}
/** The help number (was helpCellView in pictures.js). */
const helpBody = () => `<p>Members who cannot sign in see a "WhatsApp an admin" button that opens this number. Leave it empty to hide the button.</p>
    <label for="hc-c">WhatsApp number</label><input id="hc-c" type="tel" inputmode="tel" autocomplete="off" placeholder="e.g. 082 123 4567" value="${esc(S.soc.helpCell || '')}">
    <p class="msg err" id="hc-e" role="alert"></p><button class="btn" type="button" id="hc-go">Save</button>`;
/** The loading picture (was a card in Colours and writing, pictures.js). */
const loaderBody = () => '<p>What members and admins see while a page loads, on both sites. Only a super admin can change it.</p><div id="ld-pick"></div><p class="msg err" id="ld-e" role="alert"></p>';
const BODY = { notice: noticeBody, help: helpBody, loader: loaderBody };

/** The "For members" part of Society settings, one closed fold each; for a super admin, the heading of the society's rules after it. */
export function forMembersHtml() {
  return `<h2 class="mg">For members</h2>${parts().map(([k, title, now]) => `<details class="card fold" id="fm-${k}"><summary><span class="fold-t"><h2>${title}</h2><small class="muted">${now}</small></span></summary>${BODY[k]()}</details>`).join('')}
    ${superAdmin() ? '<h2 class="mg">Rules and switches</h2>' : ''}`;
}

/** 2.106.0: Claude's switch and limits, read only when the fold is opened (proposals.js is loaded then). Full admins; a super admin switches. */
export const claudeFold = () => (full() ? `<details class="card fold" id="fm-claude"><summary><span class="fold-t"><h2>Claude's proposals</h2><small class="muted">The switch and the limits</small></span></summary><div id="qp"></div></details>` : '');
export function claudeWire() {
  const d = $('fm-claude'); if (!d) return;
  const load = () => { if (d.open && !d.dataset.read) { d.dataset.read = '1'; import('./proposals.js').then((m) => m.claudeSettings(), (e) => { delete d.dataset.read; toast(e); }); } };
  d.addEventListener('toggle', load); load();
}

/** Draws one part again after a save, open, without drawing the rest of the page again. */
function again(k) {
  const d = $('fm-' + k); if (!d) return;
  const [, title, now] = parts().find(([x]) => x === k);
  d.querySelector('summary').innerHTML = `<span class="fold-t"><h2>${title}</h2><small class="muted">${now}</small></span>`;
  d.querySelectorAll(':scope > :not(summary)').forEach((x) => x.remove());
  d.insertAdjacentHTML('beforeend', BODY[k]()); d.open = true;
  forMembersWire(k);
}

/** Wires the buttons (only: one part, after it was drawn again). */
export function forMembersWire(only = '') {
  const want = (k) => (!only || only === k);
  if (want('notice') && $('nt-go')) {
    const cnt = () => { $('nt-c').textContent = `${$('nt-t').value.length} of 400 characters`; }; $('nt-t').oninput = cnt; cnt();
    const save = (text, msg) => run('adminSetNotice', { text }, 'Saving…').then(() => { S.soc.notice = text ? { text, at: new Date(), by: S.me.name } : null; toast(msg, 'done'); again('notice'); }, (e) => toast(e));
    $('nt-go').onclick = () => { if ($('nt-t').value.trim()) save($('nt-t').value.trim(), 'Members now see this notice.'); };
    if ($('nt-rm')) $('nt-rm').onclick = (ev) => twoStep(ev.target, () => save('', 'Notice removed.'));
  }
  if (want('help') && $('hc-go')) {
    $('hc-go').onclick = () => run('adminSetHelpCell', { cell: $('hc-c').value }, 'Saving…').then((r) => { S.soc.helpCell = r.helpCell || null; toast(r.helpCell ? 'Saved' : 'Removed', 'done'); again('help'); }, (e) => { $('hc-e').textContent = e.message; });
  }
  if (want('loader') && $('ld-pick')) paintLoaderPicker();
}
/** 2.60.0: the society's loader (super admins only; the server checks too). Phones remember it, so the next loader already uses it. */
function paintLoaderPicker() {
  loaderPicker($('ld-pick'), (l) => { $('ld-e').textContent = ''; run('adminSetLoader', { loader: l }, 'Saving…').then((r) => { S.soc.loader = r.loader; setSocietyLoader(r.loader); toast('Saved', 'done'); }, (e) => { $('ld-e').textContent = e.message; paintLoaderPicker(); }); }, S.soc.loader || DEFAULT_LOADER);
}

/** Society settings for an admin who is not a super admin: only the parts for members. */
export function forMembersView() {
  view(`<section>${backMore()}<h1>Society settings</h1>${forMembersHtml()}${full() ? `<h2 class="mg">Claude</h2>${claudeFold()}` : ''}</section>`);
  S.cur = 'society';
  forMembersWire(); claudeWire();
}

/** Opens the part asked for (an old link to Member notice, Help number or Claude's proposals) and shows it. */
export function openPart(at) {
  const d = at && ($('fm-' + at) || $('ss-' + at)); // 2.107.0: also a part of the society's rules ('alone')
  if (d) { d.open = true; d.scrollIntoView({ block: 'start' }); }
}

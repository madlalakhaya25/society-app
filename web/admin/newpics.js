// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.111.0, "New statement pictures" (App health > Storage and backups, super admins). The pictures of a bank statement line that Claude made and
// added to payments showed the society's balance and other people's lines. Claude sent a new one for each; here a super admin looks at
// the old and the new one and swaps them. The old picture is deleted for good. Only the picture changes, never money or a status. The
// server decides which payments may be here and checks each again when it is swapped (lib/adminnewpics.js). Numbers only, never a name.
import { esc } from './format.js';
import { run, toast, loading, readFailed } from './shell.js';
import { askSure } from './todoitems.js';

const pics = (n) => `${n} ${n === 1 ? 'picture' : 'pictures'}`;
/** What the ask says (pure). */
export const swapAsk = (n) => `Swap ${pics(n)}? The old ${n === 1 ? 'picture is' : 'pictures are'} deleted for good and cannot be brought back. No money or status changes.`;
/** The section (pure), '' when nothing waits. rows: [{ no, bp, old, fresh, again?, why? }] from adminSwapPictures. */
export function newPicsHtml(rows) {
  const list = rows || [], can = list.filter((r) => !r.why), rest = list.filter((r) => r.why);
  if (!list.length) return '';
  const open = (path, words) => (path ? `<button type="button" class="mini alt" data-file="${esc(path)}">${words}</button>` : '');
  const row = (r) => `<div class="urow">${r.why ? `<span><b>${esc(r.no)}</b> · ${esc(r.bp)}<br><span class="muted">Not now: ${esc(r.why)}</span></span>`
    : `<label class="check"><input type="checkbox" data-np="${esc(r.no)}" checked><span><b>${esc(r.no)}</b> · ${esc(r.bp)}${r.again ? '<br><span class="muted">Swapped. The old picture is still to be deleted.</span>' : ''}</span></label>`}
    <span class="row">${open(r.old, 'Old')}${open(r.fresh, 'New')}</span></div>`;
  return `<details class="acc grp" id="np-fold"><summary><span>New statement pictures (${list.length})</span></summary>
    <p class="muted accnote">The old ones show the society's balance and other people's payments. The new ones show only the payment's own bank line.</p>
    ${can.map(row).join('')}${can.length ? `<button type="button" class="btn" id="np-go">${swapWords(can.length, can.length)}</button><p class="muted" id="np-said" role="status"></p>` : ''}${rest.map(row).join('')}</details>`;
}
/** The button's words for n ticked of all (pure). */
export const swapWords = (n, all) => (!n ? 'Tick at least one' : n === all ? `Swap all (${all})` : `Swap ${n}`);

/** The section, loaded into box. It stays open after a swap. */
export async function newPicsInto(box, wasOpen = false) {
  box.innerHTML = wasOpen ? loading() : '';
  let o;
  try { o = await run('adminSwapPictures', {}, false); } catch (e) { readFailed(box, e, () => newPicsInto(box, wasOpen), { sure: true }); return; }
  if (!box.isConnected) return;
  box.innerHTML = newPicsHtml(o && o.rows);
  if (wasOpen && box.firstElementChild) box.firstElementChild.open = true;
  const go = box.querySelector('#np-go'); if (!go) return;
  const all = [...box.querySelectorAll('[data-np]')], on = () => all.filter((b) => b.checked).map((b) => b.dataset.np);
  all.forEach((b) => { b.onchange = () => { go.textContent = swapWords(on().length, all.length); go.disabled = !on().length; }; });
  go.onclick = async () => {
    const nos = on(); if (!nos.length || !await askSure(swapAsk(nos.length), `Swap ${pics(nos.length)}`)) return;
    go.disabled = true; all.forEach((b) => { b.disabled = true; });
    const left = []; let done = 0;
    try {
      // A few at a time, so a phone that loses signal keeps what was done; pressing again goes on with the rest.
      for (let i = 0; i < nos.length; i += o.max) {
        box.querySelector('#np-said').textContent = `${i} of ${nos.length} done. Keep this page open.`;
        const r = await run('adminSwapPictures', { nos: nos.slice(i, i + o.max) }, false);
        done += r.deleted.length; left.push(...r.left);
      }
      toast(left.length ? `${pics(done)} swapped. ${left.length} left:\n${left.slice(0, 3).map((x) => `${x.no}: ${x.why}`).join('\n')}` : `${pics(done)} swapped, and the old ones are deleted.`, left.length ? 'hint' : 'done');
    } catch (e) { toast(e); }
    if (box.isConnected) newPicsInto(box, true);
  };
}

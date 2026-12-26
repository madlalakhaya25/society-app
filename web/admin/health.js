// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.91.2 (tidier screens): More > App health, one page for what was three: Errors and slow calls (problems.js, super admins and the
// owner), Storage and backups (storage.js, super admins) and How the app is used (the owner's numbers that were the "More numbers"
// fold on This week: sign-ins, funnels, most used screens, admin workload, busy hours and top refusals; more.js moreNumbersHtml, which
// the server answers for the owner only). Each part is a closed fold, read only when it is opened, so the page costs no data until
// then. Who sees each part is as before. The old names (problems, storage, errors, usage) open this page at their part (adminnav.js).
import { esc } from './format.js';
import { $, S, superAdmin } from './state.js';
import { view, backMore, loading } from './shell.js';
import { problemsInto } from './problems.js';
import { storageInto } from './storage.js';
import { moreNumbersHtml } from './more.js';

/** The parts this admin may open: [id, title, what is in it, load into box]. */
function parts() {
  const sup = superAdmin(), owner = !!(S.me && S.me.owner);
  return [
    (sup || owner) && ['problems', 'Errors and slow calls', 'What went wrong in the last 7 days', problemsInto],
    sup && ['storage', 'Storage and backups', 'Files, slips kept in Google Drive, the nightly backup', storageInto],
    owner && ['numbers', 'How the app is used', 'Sign-ins, funnels, most used screens, admin workload, busy hours, refusals', async (box) => {
      box.innerHTML = loading();
      try { box.innerHTML = await moreNumbersHtml(); } catch (e) { box.innerHTML = `<p class="msg err">${esc(e.message || 'Could not load the numbers. Please try again.')}</p>`; box.dataset.got = ''; }
    }],
  ].filter(Boolean);
}

/** The page. at: the part to open at once (problems, storage or numbers). */
export function healthView(at = '') {
  const list = parts();
  // Group folds, not cards: each part has cards of its own, and a card inside a card leaves too little room on a phone.
  view(`<section>${backMore()}<h1>App health</h1><p class="muted">How the app is doing. Counts only, never a member's details. Each part loads when you open it.</p>
    ${list.map(([k, title, what]) => `<details class="acc grp" id="hl-${k}"><summary><span class="fold-t"><h2>${esc(title)}</h2><small class="muted">${esc(what)}</small></span></summary><div id="hl-${k}-box"></div></details>`).join('')}
    ${list.length ? '' : '<p class="muted">Nothing here for you.</p>'}</section>`);
  S.cur = 'health';
  for (const [k, , , load] of list) {
    const d = $('hl-' + k), box = $(`hl-${k}-box`);
    d.addEventListener('toggle', () => { if (d.open && !box.dataset.got) { box.dataset.got = '1'; load(box); } });
  }
  const d = at && $('hl-' + at);
  if (d) { d.open = true; d.scrollIntoView({ block: 'start' }); }
}

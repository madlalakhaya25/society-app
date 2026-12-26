// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.56.1 (item 2 of the admin review): the phone's Back button and the bottom sheets (#ask: Reject, Undo, a reason, a yes or no).
// Before, Back changed the screen under an open sheet, and its button then sent nothing. Now each sheet is one history entry:
// Back closes the sheet (as Cancel does) and the page stays. A sheet closed by its own button leaves its entry as a copy of the
// page, which the next Back skips (or the next screen or sheet takes its place), so Back never needs two presses.

/**
 * The rules, on a history object (window.history in the app; a stand-in in the unit tests). url: the address to keep.
 *   opened(): a sheet appeared · closed(): it went by its own button · pop(): what a Back means now ('sheet': close the sheet and
 *   draw nothing; 'skip': a copy entry was left, so go back once more; '': as before) · push(state): a new screen's entry.
 */
export function sheetNav(hist, url = () => undefined) {
  // 2.95.1: after a refresh the sheet is gone, so an entry it left is a copy of the page.
  let open = false, dup = !!(hist.state && (hist.state.sheet || hist.state.dup)), after = null;
  const now = () => ({ ...(hist.state || {}) });
  const put = (how, s) => { try { hist[how](s, '', url()); } catch (e) { /* an old browser: Back just works as before */ } };
  return {
    get open() { return open; },
    get dup() { return dup; },
    opened() {
      if (open) return; // a sheet that takes the place of another keeps the same entry
      open = true;
      const s = now(); s.sheet = 1; delete s.dup;
      put(dup ? 'replaceState' : 'pushState', s); dup = false;
    },
    closed() {
      if (!open) return;
      open = false;
      const s = now(); if (!s.sheet) return;
      delete s.sheet; s.dup = 1; put('replaceState', s); dup = true;
    },
    pop() {
      if (after) { const f = after; after = null; f(); return 'skip'; }
      if (open) { open = false; dup = false; return 'sheet'; }
      if (dup) { dup = false; try { hist.back(); } catch (e) { /* stays */ } return 'skip'; }
      return '';
    },
    push(state) { put(dup ? 'replaceState' : 'pushState', state); dup = false; },
    /** 2.95.1: run fn on the page's own entry: the copy a closed sheet left is stepped off first. */
    settle(fn) { if (!dup) { fn(); return; } dup = false; after = fn; try { hist.back(); } catch (e) { after = null; fn(); } },
  };
}

/**
 * The app's own: window.history, kept in step with #ask by watching the page (every sheet is a #ask added to the body). 2.95.1: and with
 * #lb, a slip shown large: Back closes it (before, the page under it changed).
 */
export const SHEETS = typeof history !== 'undefined' ? sheetNav(history, () => location.href) : null;
export function watchSheets() {
  if (!SHEETS || typeof MutationObserver === 'undefined') return;
  new MutationObserver(() => { if (document.getElementById('ask') || document.getElementById('lb')) SHEETS.opened(); else SHEETS.closed(); }).observe(document.body, { childList: true });
}
/** Back closed the sheet: the same as its Cancel button, so the question that opened it gets "cancelled". */
export function cancelSheet() {
  const lb = document.querySelector('#lb [data-lbclose]'); if (lb) { lb.click(); return; } // the slip is over everything
  const d = document.getElementById('ask'); if (!d) return;
  const b = d.querySelector('#ask-no');
  if (b) b.click(); else d.remove();
}
/** A sheet's button found its item gone (the list was read again, or another admin dealt with it): said, never silent. */
export const goneWords = (what) => `Not saved: open ${what} again.`;

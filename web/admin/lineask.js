// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.104.0, the bank line at the confirm (the rule and the words are the server's: claim.js bankStop, confirmline.js). When a saved
// statement covers a payment's paid date and the payment has no bank line, the confirm asks: one of the free lines of its amount
// ("This is its bank line"), or "No bank line: say why". No page state here, so the unit tests check the pieces.
import { esc, fmtDate, R } from './format.js';
import { NO_LINE_MIN, noLineStop } from './claim.js';

/** Does the server's answer ask for the bank line? */
export const asksLine = (message) => /this payment has no bank line\. Choose its line/.test(String(message || ''));
const btn = 'button type="button"';
/** The sheet. b: { stop, topUp?, lines: [{ key, d, amount, desc, says }] } (adminPayHistory's bank). */
export function lineAskHtml(x, b) {
  const lines = b.lines || [];
  const row = (l, i) => `<div class="laline"><p><b>${esc(fmtDate(l.d))} · ${esc(R(l.amount))}</b><br>${esc(l.desc)}<br><small class="muted">${esc(l.says)}</small></p>
    <${btn} class="btn alt sm" data-la="${i}" aria-label="This is its bank line: ${esc(fmtDate(l.d))}, ${esc(R(l.amount))}">This is its bank line</button></div>`;
  const none = b.topUp ? '<p class="muted">Its line cannot be chosen here: two admins tie it in Bank and fixes.</p>' : `<p class="muted">No free line of ${esc(R(x.amount))} within 3 days of ${esc(fmtDate(x.paidOn))} fits this member.</p>`;
  return `<div class="askbox" role="dialog" aria-modal="true" aria-labelledby="ask-t"><h2 id="ask-t">The bank line of ${esc(x.no)}</h2>
    <p>${esc(b.stop)}</p>${lines.length ? lines.map(row).join('') : none}
    <${btn} class="btn alt" id="ask-none" aria-expanded="false" aria-controls="ask-nw">No bank line: say why</button>
    <div id="ask-nw" hidden><label for="ask-i">Why is there no bank line? At least ${NO_LINE_MIN} letters (kept on the payment and in the log)</label><input id="ask-i" autocomplete="off" maxlength="160">
    <p class="msg err hide" id="ask-e" role="alert"></p><${btn} class="btn" id="ask-ok">Confirm without a line</button></div>
    <${btn} class="btn alt" id="ask-no">Cancel</button></div>`;
}
/** Opens the sheet. Resolves to { lineKey }, { noLineWhy }, or null when the admin cancels. */
export function askLine(x, b) {
  return new Promise((resolve) => {
    const old = document.getElementById('ask'); if (old) old.remove();
    const d = document.createElement('div'); d.id = 'ask'; d.innerHTML = lineAskHtml(x, b);
    document.body.appendChild(d);
    const at = (s) => d.querySelector(s);
    const key = (e) => { if (e.key === 'Escape') { e.preventDefault(); done(null); } };
    const done = (v) => { document.removeEventListener('keydown', key, true); d.remove(); resolve(v); };
    document.addEventListener('keydown', key, true);
    d.querySelectorAll('[data-la]').forEach((el) => { el.onclick = () => done({ lineKey: b.lines[Number(el.dataset.la)].key }); });
    at('#ask-none').onclick = () => { at('#ask-nw').hidden = false; at('#ask-none').setAttribute('aria-expanded', 'true'); at('#ask-i').focus(); };
    at('#ask-ok').onclick = () => {
      const why = at('#ask-i').value.trim(), bad = noLineStop(why);
      if (bad) { at('#ask-e').textContent = bad; at('#ask-e').classList.remove('hide'); return at('#ask-i').focus(); }
      return done({ noLineWhy: why });
    };
    at('#ask-no').onclick = () => done(null); d.onclick = (e) => { if (e.target === d) done(null); };
    (at('[data-la]') || at('#ask-none')).focus();
  });
}

/** Payments asked about in one call (adminhistory.js COUNT_MAX). */
export const LINES_ONCE = 60;
/**
 * "Confirm the N on the statement" (pure): which of the payments go on, with their line, and which wait for a person. asked: { [no]: { stop,
 * key? } } from the server. Returns { go: [{ x, more }], left: [x], words: for the question }.
 */
export function seenPlan(items, asked = {}) {
  const go = [], left = [];
  for (const x of items) { const a = asked[x.no]; if (!a) go.push({ x, more: {} }); else if (a.key) go.push({ x, more: { lineKey: a.key } }); else left.push(x); }
  const tied = go.filter((g) => g.more.lineKey).length;
  const words = [tied ? `${tied} ${tied === 1 ? 'is' : 'are'} tied to the bank line the statement check found.` : '', left.length ? leftWords(left) : ''].filter(Boolean).join(' ');
  return { go, left, words };
}
export const leftWords = (left) => `${left.map((x) => x.no).join(', ')}: open ${left.length === 1 ? 'it' : 'each one'} and choose its bank line, or say why there is none.`;

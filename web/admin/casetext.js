// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.49.0 (the owner, 22 December 2026: "clearly show BPs affected and drop down the details"): the things a money check or a fix found,
// each as one closed line (the member, what it is) that opens to its facts. The words and shapes only (pure, tested); fixmoney.js and
// nightcheck.js draw them with casesHtml. Only record numbers, dates and amounts are shown, never names.
import { esc, fmtDate } from './format.js';

/** The BP numbers in a text, in order, once each. */
export const bpsIn = (t) => [...new Set(String(t || '').match(/\bBP-\d{4}\b/g) || [])];
/** "2026-12-03" → the date as the admin site shows it, anywhere in a text. */
export const nice = (t) => newNames(t).replace(/\b20\d\d-\d\d-\d\d\b/g, (d) => fmtDate(d));

/**
 * The quick wins (26 Dec 2026): the server's case texts still say page names from before 2.90.0 and 2.91.0. They are put right here,
 * as bankplaces.js todoWords does for the statement's groups; the server's words about who approves are never changed.
 */
export const newNames = (t) => String(t || '')
  .replace(/Book them in Fix the money, Money out\./g, 'Write them down in Checks on all records.')
  .replace(/Fix the money, Money out\b/g, 'Checks on all records, Money out not in the ledger')
  .replace(/then use Bank lines\b/g, 'then open the statement in Bank and app')
  .replace(/\bFix the money\b/g, 'Checks on all records')
  .replace(/\bBank (?:vs app|and fixes)\b/g, 'Bank and app') // 2.106.0: Bank and fixes is Bank and app (a text saved before it)
  .replace(/\bTo do,? (?:> )?Needs your approval\b/g, 'Approvals');

/**
 * One thing found, ready to draw: { bps, head (the closed line, after the BP number), why (what is wrong, in full), facts }.
 * c: the server's case ({ text, bps, facts }, moneycases.js), or { text } from a check saved before 2.49.0 or from a fix's own list.
 */
const SHORT = 44; // a closed line is at most two lines on the smallest phone: a longer one is cut there and said in full inside
const cut = (t) => (t.length <= SHORT ? t : `${t.slice(0, SHORT).replace(/\s+\S*$/, '')}…`);
export function caseView(c) {
  const text = String((c && c.text) || ''), bps = c && c.bps && c.bps.length ? c.bps : bpsIn(text), facts = (c && c.facts) || [];
  if (facts.length || !/ · /.test(text)) {
    // "BP-0101 L-0007: marked paid, but…" → the number is on the chip, so the line starts with what it is about.
    const at = text.search(/: /), before = at > 0 && at < 60 ? text.slice(0, at) : '', about = bps.reduce((t, b) => t.replace(b, ''), before).trim();
    const full = nice(about || text), head = cut(full);
    return { bps, head, why: nice(before && head === full ? text.slice(at + 2) : text).replace(/^./, (x) => x.toUpperCase()), facts: facts.map(([k, v]) => [k, nice(v)]) };
  }
  // A fix's row: "id · what · why · Evidence: …": the first two parts on the line, every part inside.
  const parts = text.split(' · ').map((p) => p.trim()).filter(Boolean), first = parts.filter((p) => !bps.includes(p));
  // Its record number ("cost-1a2b3c4d") is inside only.
  const said = first.length > 1 && /^[a-z]{2,}-[\w-]+$/.test(first[0]) ? first.slice(1) : first;
  return { bps, head: cut(nice(said.slice(0, 2).join(' · '))), why: '', lines: first.map(nice), facts: [] };
}

/** Every member the things found affect, once each, in order. */
export const affected = (cases) => [...new Set((cases || []).flatMap((c) => caseView(c).bps))].sort();

const chip = (bp) => `<button class="bpchip" type="button" data-bp="${esc(bp)}">${esc(bp)}</button>`;
/** "Members affected: 3" and their BP numbers (tap one to open the member); '' when no member is. more: how many are not listed. */
export function affectedHtml(bps, more = 0) {
  if (!bps.length) return more ? '' : '<p class="muted">No member is affected.</p>';
  return `<h3>${bps.length} ${bps.length === 1 ? 'member' : 'members'} affected${more ? ' so far' : ''}</h3><div class="bpchips">${bps.map(chip).join('')}</div>`;
}

/** The things found, one closed line each. extra(c, i): more to show inside (a Drop button). */
export function casesHtml(cases, extra = () => '') {
  return `<div class="cases">${(cases || []).map((c, i) => {
    const v = caseView(c), who = v.bps.length > 2 ? `${v.bps.length} members` : v.bps.join(', ');
    return `<details class="case"><summary><span class="ctop">${who ? `<small class="cbp">${esc(who)}</small>` : ''}<span class="chead">${esc(v.head)}</span></span></summary><div class="cbody">
      ${v.why ? `<p>${esc(v.why)}</p>` : ''}${v.lines ? v.lines.map((l) => `<p>${esc(l)}</p>`).join('') : ''}
      ${v.facts.length ? `<dl class="cfacts">${v.facts.map(([k, x]) => `<div><dt>${esc(k)}</dt><dd>${esc(x)}</dd></div>`).join('')}</dl>` : ''}
      ${v.bps.length && v.bps.length <= 2 ? `<div class="row">${v.bps.map((b) => `<button class="mini alt" type="button" data-bp="${esc(b)}">Open ${esc(b)}</button>`).join('')}</div>` : ''}${extra(c, i)}</div></details>`;
  }).join('')}</div>`;
}
/** The quick wins (26 Dec 2026): a check's one button (fixtext.js checkGo), filled: it opens the member, or the page at the thing. */
export const goButton = (g) => (g ? `<button class="btn" type="button" ${g.bp ? `data-bp="${esc(g.bp)}"` : `data-go="${esc(g.go)}"${g.tab ? ` data-tab="${esc(g.tab)}"` : ''}`}>${esc(g.label)}</button>` : '');

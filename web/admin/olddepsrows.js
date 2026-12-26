// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.92.8: the rows of the old deposits typed by hand on This statement (olddeps.js wires them), and what happened to a closed one. Pure:
// no page, no server, so the unit tests read them. Admins only: no member text.
import { esc, fmtDate } from './format.js';

/** "R1,344.30", always with the cents (the deposits and lines are in rands). */
export const rr = (v) => { const c = Math.round(Math.abs(Number(v) || 0) * 100); return `R${String(Math.floor(c / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${String(c % 100).padStart(2, '0')}`; };
export const nw = (t) => `<span class="nw">${esc(t)}</span>`;
const facts = (list) => `<dl class="kv">${list.filter(([, v]) => v).map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>`;
/** What is wrong with the row, said first. */
export const OD_TITLE = Object.freeze({ certain: 'Typed by hand: bank line found', possible: 'Typed by hand: which bank line?', none: 'Typed by hand: no bank line' });
const lineWords = (l) => `${nw(fmtDate(l.d))} · ${esc(rr(l.in))}${l.desc ? ` · ${esc(l.desc)}` : ''}`;

/** One open deposit (pure): closed, what is wrong and the amount; opened, its facts and its one button. */
export function oldRowHtml(d) {
  const id = esc(d.id), one = d.lines[0];
  const typed = [['Typed by hand', `${nw(fmtDate(d.date))} · ${esc(rr(d.amount))}`], ['Words typed', esc(d.desc)], ['Before', d.was ? `Recorded as ${nw(d.was)}, which was rejected or undone` : '']];
  // The used lines that fit (not on a certain row): often the deposit is money recorded already, and is set aside.
  const used = (d.taken || []).map((t) => `${nw(fmtDate(t.d))}: ${nw(t.what)}${t.why ? ` <span class="muted">(${esc(t.why)})</span>` : ''}`).join('<br>');
  let body;
  if (d.answer === 'certain') {
    body = `${facts([...typed, ['Bank line', lineWords(one)], ['Why', esc(one.why)]])}
      <div class="mcact bxacts"><button class="btn sm" type="button" data-odlink="${id}" data-key="${esc(one.key)}">Link to this line</button></div>`;
  } else if (d.answer === 'possible') {
    // Nothing ticked first when a used line fits too: the admin chooses.
    body = `${facts([...typed, ['Used already', used]])}<fieldset class="odpick"><legend class="muted">Which bank line is it?</legend>
      ${d.lines.map((l, k) => `<label class="check"><input type="radio" name="od-${id}" value="${esc(l.key)}"${k === 0 && !used ? ' checked' : ''}><span>${lineWords(l)}<small>${esc(l.why)}</small></span></label>`).join('')}
      ${d.aside ? `<label class="check"><input type="radio" name="od-${id}" value=""><span>None of these: set it aside${used ? ' (it may be recorded already)' : ''}</span></label>` : ''}</fieldset>
      <div class="mcact bxacts"><button class="btn sm" type="button" data-odpick="${id}">Link to the ticked line</button></div>`;
  } else {
    body = `${facts([...typed, ['Bank line', d.covered ? 'None free of this amount within 3 days' : 'No saved statement has this date'], ['Used already', used]])}
      ${d.aside ? `<div class="mcact bxacts"><button class="btn sm" type="button" data-odaside="${id}">Set aside</button></div>`
    // 2.92.8 (the review of #365): it is the one free line of its date and amount, which names someone else. Set aside, This statement
    // would count that line as dealt with and hide that money; the server refuses it too (adminolddeposits.asideBlock).
    : '<p class="muted">Its date and amount are a bank line that is not recorded yet. Record that line for its member in Say who paid first (it asks why: say this deposit is other money). Then set this aside.</p>'}`;
  }
  return `<div class="bgrow bxr" data-odrow="${id}"><details class="bxd"><summary><span class="bxt">${OD_TITLE[d.answer]}<small>${nw(fmtDate(d.date))} · ${esc(d.desc)}</small></span><b class="amt">${esc(rr(d.amount))}</b></summary>
    <div class="bxbody"><div class="fix">${body}</div></div></details></div>`;
}

/** The group (pure): '' when nothing is open. */
export function oldDepsHtml(r) {
  const open = (r && r.open) || [];
  if (!open.length) return '';
  return `<details class="card bxlist bxsec" data-bxsec="olddeps" data-dir="in" id="od"><summary><span class="bxt">Old deposits: find the bank line<small>${open.length} to look at</small></span><b class="amt">${esc(rr(r.total))}</b></summary>
    <p class="muted bxtodo">Typed by hand before every statement line was kept. Link each one to its bank line: the deposit is closed and the line stays in Say who paid, where you record it for the member. No money moves.</p>
    ${open.map(oldRowHtml).join('')}</details>`;
}

/** A closed one (pure): what happened to it. */
export function closedWords(d) {
  if (d.status === 'on statement' && d.line) return `Linked to the bank line of ${fmtDate(d.line.d)}`;
  if (d.status === 'set aside') return `Set aside${d.note ? `: ${d.note}` : ''}`;
  if (d.status === 'assigned') return `Recorded as ${d.payNo}${d.bp ? ` for ${d.bp}` : ''}`;
  return d.status;
}

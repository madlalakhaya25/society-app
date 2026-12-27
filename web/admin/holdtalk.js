// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.51.0 (the owner, 22 Dec 2026): To do > On hold. What members on hold chose on their Home page (the server's pledge.js): asked for
// help, asked to leave, promised a day that passed, promised a day that still runs, or no choice yet. Full admins only. Every member
// is contacted privately, one by one; nothing here ends a hold or removes anyone by itself.
// 2.55.3 (the owner, 22 Dec 2026): everyone on hold is here from the first day (before, no choice only after 14 days). That can be about
// 100 members, so in "No choice yet" each one is a short row that opens to the card, with a search box on top.
import { esc, R, fmtDate, wa, nameCase } from './format.js';
import { holdMsg } from './remindmsg.js'; // the WhatsApp words (pure, tested there)
import { S, $, full } from './state.js';
import { run, toast, loadExtras, empty, twoStep } from './shell.js';
import { renderTodo, isOpen, wireFolds } from './todo.js';
import { clueSlot } from './flags.js';
import { paintClues } from './holdclue.js'; // 2.106.0: Check first

const rowsNow = () => (S.extra && S.extra.more && S.extra.more.holds) || [];
const day = (d) => (d ? fmtDate(new Date(d + 'T12:00:00+02:00')) : '');
const PARTS = [
  ['leave', 'Want to leave', 'They have 7 days to change their mind. Phone them once: we would love them to stay. Money paid ahead is given back on their member page afterwards.'],
  ['help', 'Asked for help', 'Contact each one privately. You can agree on a day, at most 28 days away. Their support stays on hold until everything late is paid.'],
  ['passed', 'Their day has passed', 'Send one kind reminder. There is no fine, and nobody is removed.'],
  ['silent', 'No choice yet', 'On hold, and nothing chosen in the app yet. Send each one the WhatsApp: they answer with a number. Save what they answer here. Members who owe one contribution are listed first, then two, then more. Their support stays on hold until everything late is paid and checked.'],
  ['stay', 'Promised a day', 'Nothing to do. If the day passes, they move up this list. Saved a wrong day, or agreed on a new one? Change it here.'],
];
/**
 * 2.81.0 (the owner, 24 Dec 2026): their own pay link in the WhatsApp message (paylink.js). Made only when tapped: a new link stops
 * the one before. Not for a member who asked to leave.
 */
// 2.81.0: only full admins make pay links (paylink.js), so a limited admin never sees the button.
const linkBit = (r) => (r.kind === 'leave' || !full() ? '' : S.payLinks[r.bp]
  ? `<p class="msg ok">Their own pay link is in the message. It works until ${esc(fmtDate(new Date(S.payLinks[r.bp].until)))}, for one proof.</p>`
  : `<button class="btn alt" type="button" data-hpl="${esc(r.bp)}">Add their own pay link</button>`);
const card = (r) => `<div class="card">${r.kind === 'silent' ? '' /* its row says it */ : `<h3>${esc(r.n)} ${esc(r.s)}</h3><p class="muted">${esc(r.bp)} · owes ${R(r.amount)} that is late</p>`}
  ${clueSlot(r.bp)}
  ${r.kind === 'leave' ? `<p>${r.ready ? 'The 7 days are over: you can confirm it.' : `You can confirm from ${esc(day(r.confirmFrom))}.`}${r.credit > 0 ? ` ${R(r.credit)} paid ahead is to be given back.` : ''}</p>` : ''}${r.until ? `<p>Day: ${esc(day(r.until))}</p>` : ''}
  ${r.told ? `<p class="msg ok">Contacted by ${esc(r.told)}</p>` : ''}
  ${r.kind === 'stay' ? '' : `${wa(r.c, '') ? `${linkBit(r)}<a class="btn alt" target="_blank" rel="noopener" data-htold="${esc(r.bp)}" href="${esc(wa(r.c, holdMsg({ ...r, link: S.payLinks[r.bp] })))}">WhatsApp them</a>` : '<p class="muted">No cellphone number on file.</p>'}
    <button class="btn alt" type="button" data-hcall="${esc(r.bp)}">I phoned them</button>`}
  ${answers(r)}
  ${r.kind !== 'leave' ? `<details><summary>${r.kind === 'stay' ? 'Change the day' /* 2.55.3: a wrong day could not be put right until it passed */ : 'Agree on a day'}</summary><label for="hd-${esc(r.bp)}">They pay ${R(r.amount)} by</label><input type="date" id="hd-${esc(r.bp)}"><button class="btn" type="button" data-hagree="${esc(r.bp)}">Save the day</button></details>` : ''}
  ${r.kind === 'leave' && r.ready ? `<button class="btn bad" type="button" data-hleave="${esc(r.bp)}">Confirm that they leave</button>` : ''}</div>`;

/**
 * The way back (the owner, 24 Dec 2026): what the member answered to the WhatsApp, saved in one or two taps (pledge.js adminPledge).
 *   1 a day: their own day, at most 14 days away, as in the app   2 needs help   3 a note only: they ask to leave in the app
 * Only while nothing is chosen yet, or their day has passed. A member who never paid a contribution is phoned first.
 */
const DAY_MS = 864e5;
const saToday = (plus = 0) => new Date(Date.now() + plus * DAY_MS + 2 * 36e5).toISOString().slice(0, 10);
function answers(r) {
  if (!['silent', 'passed'].includes(r.kind)) return '';
  const B = esc(r.bp);
  return `${r.helped === 0 ? '<p class="msg warn"><b>Phone them.</b> They never paid a contribution: maybe nobody explained how it works.</p>' : ''}
  ${r.said3 ? `<p class="msg warn">Answered 3, wants to leave (saved by ${esc(r.said3)}). They must ask in the app themselves, and have 7 days to change their mind. Until then nothing changes.</p>` : ''}
  <p class="muted">What did they answer?</p><div class="qbtns" role="group" aria-label="What did they answer?">
    <button class="mini alt" type="button" data-hans1="${B}" aria-expanded="false">1: a day</button><button class="mini alt" type="button" data-hhelp="${B}">2: needs help</button>${r.said3 ? '' : `<button class="mini alt" type="button" data-hsaid3="${B}">3: wants to leave</button>`}</div>
  <div class="hide" id="ha-${B}"><label for="ha1-${B}">The day they will pay ${R(r.amount)} (at most 14 days away)</label><input type="date" id="ha1-${B}" min="${saToday()}" max="${saToday(14)}"><button class="btn" type="button" data-hans1go="${B}">Save their day</button></div>`;
}

/** One member with no choice yet: a short row that opens to the card. The ones already contacted come last (pledge.js). */
const quietRow = (r) => `<details class="acc req" data-fold="h:${esc(r.bp)}" data-hq="${esc(`${r.bp} ${r.n} ${r.s} ${r.c}`.toLowerCase())}"${isOpen('h:' + r.bp, false) ? ' open' : ''}><summary><span class="srq"><span class="srqh"><b>${esc(r.bp)}</b> · ${esc(nameCase(`${r.n} ${r.s}`))}</span>
  <small class="srqs"><span>owes ${R(r.amount)} that is late${r.owes > 1 ? ` (${r.owes} contributions)` : ''}</span>${r.helped === 0 ? ' <span class="chip warn">Phone them</span>' : ''}${r.told ? ' <span class="chip ok">Contacted</span>' : ''}${clueSlot(r.bp, true)}</small></span></summary>${card(r)}</details>`;
/** "No choice yet": how many still to contact, the search box (more than 10 members) and the rows. */
function quietHtml(mine) {
  const told = mine.filter((r) => r.told).length;
  return `${told ? `<p><b>${mine.length - told} to contact</b> · ${told} contacted</p>` : ''}
    ${mine.length > 10 ? '<label for="hold-q">Find in this list</label><input id="hold-q" type="search" placeholder="Name, BP or cellphone" autocomplete="off">' : ''}
    ${mine.map(quietRow).join('')}<p class="muted hide" id="hold-none" role="status">Nobody in this list fits.</p>`;
}

export function holdsHtml() {
  const rows = rowsNow();
  if (!rows.length) return empty('Nobody on hold is waiting for you.');
  return `<p class="muted">Only full admins see this. Never post it in a group. Not here: a member whose payment for everything late waits to be checked, and a family with an open support request or a death in the last 30 days.</p>` + PARTS.map(([k, h, why]) => {
    const mine = rows.filter((r) => r.kind === k); if (!mine.length) return '';
    return `<details class="fold" data-fold="h:${k}"${isOpen('h:' + k, k !== 'stay') ? ' open' : ''}><summary><h2>${esc(h)} · ${mine.length}</h2></summary><p class="muted">${esc(why)}</p>${k === 'silent' ? quietHtml(mine) : mine.map(card).join('')}</details>`;
  }).join('');
}
/** Show only the rows of "No choice yet" that fit what is typed; it stays typed when the list is drawn again after a save. */
function filterRows(box) {
  const q = (S.holdQ || '').trim().toLowerCase(), all = [...box.querySelectorAll('[data-hq]')];
  all.forEach((d) => { d.hidden = !q.split(/\s+/).every((w) => d.dataset.hq.includes(w)); });
  $('hold-none').classList.toggle('hide', !all.length || all.some((d) => !d.hidden));
}
export function holdsWire(box) {
  wireFolds(box); // what is open stays open after a save
  paintClues(box);
  const q = $('hold-q');
  if (q) { q.value = S.holdQ || ''; q.oninput = () => { S.holdQ = q.value; filterRows(box); }; filterRows(box); }
  const at = (bp) => rowsNow().find((r) => r.bp === bp) || {};
  const again = async () => { try { await loadExtras(true); } catch (e) { toast(e); } if ($('todolist')) renderTodo(); };
  const send = (data, ok, text = 'Saving…') => run('adminPledge', data, text).then(() => { toast(ok, 'done'); return again(); }, (e) => toast(e));
  const each = (name, fn) => box.querySelectorAll(`[data-${name}]`).forEach((b) => { b.addEventListener('click', () => fn(b, b.dataset[name])); });
  // 2.81.0: make their pay link, then the WhatsApp message carries it (drawn again with the link in it).
  each('hpl', (b, bp) => run('adminPayLink', { op: 'make', bp }, 'Making a link…').then((l) => { S.payLinks[bp] = l; renderTodo(); }, (e) => toast(e)));
  each('htold', (b, bp) => send({ op: 'told', bp, kind: at(bp).kind }, 'Saved: you contacted them.', false));
  each('hcall', (b, bp) => send({ op: 'told', bp, kind: at(bp).kind }, 'Saved: you phoned them.'));
  each('hagree', (b, bp) => send({ op: 'agree', bp, until: $('hd-' + bp).value }, 'Saved. The member sees the day in the app.'));
  each('hleave', (b, bp) => twoStep(b, () => send({ op: 'leave', bp }, 'Saved: marked as left. Give back any money paid ahead on their member page.')));
  // The way back: their answer to the WhatsApp.
  each('hans1', (b, bp) => { const d = $('ha-' + bp), open = d.classList.toggle('hide') === false; b.setAttribute('aria-expanded', String(open)); if (open) $('ha1-' + bp).focus(); });
  each('hans1go', (b, bp) => send({ op: 'agree', bp, until: $('ha1-' + bp).value, said: 1 }, 'Saved: their day. The member sees it in the app.'));
  each('hhelp', (b, bp) => send({ op: 'help', bp }, 'Saved: they need help. Contact them privately and agree on a day.'));
  each('hsaid3', (b, bp) => twoStep(b, () => send({ op: 'said3', bp }, 'Saved as a note. They ask to leave in the app themselves, with 7 days to change their mind.')));
}

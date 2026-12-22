// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.51.0 (the owner, 22 Dec 2026): To do > On hold. What members on hold chose on their Home page (the server's pledge.js): asked for
// help, asked to leave, promised a day that passed, promised a day that still runs, or no choice yet. Full admins only. Every member
// is contacted privately, one by one; nothing here ends a hold or removes anyone by itself.
// 2.55.3 (the owner, 22 Dec 2026): everyone on hold is here from the first day (before, no choice only after 14 days). That can be about
// 100 members, so in "No choice yet" each one is a short row that opens to the card, with a search box on top.
import { esc, R, fmtDate, wa, first, nameCase } from './format.js';
import { S, $ } from './state.js';
import { run, toast, loadExtras, empty, twoStep } from './shell.js';
import { renderTodo, isOpen, wireFolds } from './todo.js';

const rowsNow = () => (S.extra && S.extra.more && S.extra.more.holds) || [];
const day = (d) => (d ? fmtDate(new Date(d + 'T12:00:00+02:00')) : '');
const PARTS = [
  ['leave', 'Want to leave', 'They have 7 days to change their mind. Phone them once: we would love them to stay. Money paid ahead is given back on their member page afterwards.'],
  ['help', 'Asked for help', 'Contact each one privately. You can agree on a day, at most 28 days away. Their support stays on hold until everything late is paid.'],
  ['passed', 'Their day has passed', 'Send one kind reminder. There is no fine, and nobody is removed.'],
  ['silent', 'No choice yet', 'On hold, and nothing chosen in the app yet. Contact each one privately. When you agree on a day together, at most 28 days away, save it here. Their support stays on hold until everything late is paid.'],
  ['stay', 'Promised a day', 'Nothing to do. If the day passes, they move up this list. Saved a wrong day, or agreed on a new one? Change it here.'],
];
/** The private WhatsApp message, written for the admin. */
export function holdMsg(r) {
  const hi = `Sawubona ${first(r.n)}, this is Busizwe Phuthuma. `;
  if (r.kind === 'leave') return `${hi}We saw that you asked to leave. We would love you to stay. Can we talk? If money is tight, we can agree on a day that works for you. You can still change your mind in the app. Siyabonga.`;
  if (r.kind === 'help') return `${hi}Thank you for telling us that you need help. This stays between you and the admins. You owe ${R(r.amount)} that is late. Which day would work for you? You can pay R75 at a time. Siyabonga.`;
  if (r.kind === 'passed') return `${hi}You hoped to pay ${R(r.amount)} by ${day(r.until)}. If you have paid, thank you: please send us the proof. If not, please pay, or tell us how we can help. Only the admins know. Siyabonga.`;
  return `${hi}Your family's support is on hold because ${R(r.amount)} is late. We would love you to stay. Please open the app and choose: I am staying, I need help, or I want to leave. You can also answer here. Only the admins know. Siyabonga.`;
}
const card = (r) => `<div class="card">${r.kind === 'silent' ? '' /* its row says it */ : `<h3>${esc(r.n)} ${esc(r.s)}</h3><p class="muted">${esc(r.bp)} · owes ${R(r.amount)} that is late</p>`}
  ${r.kind === 'leave' ? `<p>${r.ready ? 'The 7 days are over: you can confirm it.' : `You can confirm from ${esc(day(r.confirmFrom))}.`}${r.credit > 0 ? ` ${R(r.credit)} paid ahead is to be given back.` : ''}</p>` : ''}${r.until ? `<p>Day: ${esc(day(r.until))}</p>` : ''}
  ${r.told ? `<p class="msg ok">Contacted by ${esc(r.told)}</p>` : ''}
  ${r.kind === 'stay' ? '' : `${wa(r.c, '') ? `<a class="btn alt" target="_blank" rel="noopener" data-htold="${esc(r.bp)}" href="${esc(wa(r.c, holdMsg(r)))}">WhatsApp them</a>` : '<p class="muted">No cellphone number on file.</p>'}
    <button class="btn alt" type="button" data-hcall="${esc(r.bp)}">I phoned them</button>`}
  ${r.kind !== 'leave' ? `<details><summary>${r.kind === 'stay' ? 'Change the day' /* 2.55.3: a wrong day could not be put right until it passed */ : 'Agree on a day'}</summary><label for="hd-${esc(r.bp)}">They pay ${R(r.amount)} by</label><input type="date" id="hd-${esc(r.bp)}"><button class="btn" type="button" data-hagree="${esc(r.bp)}">Save the day</button></details>` : ''}
  ${r.kind === 'leave' && r.ready ? `<button class="btn bad" type="button" data-hleave="${esc(r.bp)}">Confirm that they leave</button>` : ''}</div>`;

/** One member with no choice yet: a short row that opens to the card. The ones already contacted come last (pledge.js). */
const quietRow = (r) => `<details class="acc req" data-fold="h:${esc(r.bp)}" data-hq="${esc(`${r.bp} ${r.n} ${r.s} ${r.c}`.toLowerCase())}"${isOpen('h:' + r.bp, false) ? ' open' : ''}><summary><span class="srq"><span class="srqh"><b>${esc(r.bp)}</b> · ${esc(nameCase(`${r.n} ${r.s}`))}</span>
  <small class="srqs"><span>owes ${R(r.amount)} that is late</span>${r.told ? ' <span class="chip ok">Contacted</span>' : ''}</small></span></summary>${card(r)}</details>`;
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
  const q = $('hold-q');
  if (q) { q.value = S.holdQ || ''; q.oninput = () => { S.holdQ = q.value; filterRows(box); }; filterRows(box); }
  const at = (bp) => rowsNow().find((r) => r.bp === bp) || {};
  const again = async () => { try { await loadExtras(true); } catch (e) { toast(e.message, 'err'); } if ($('todolist')) renderTodo(); };
  const send = (data, ok, text = 'Saving…') => run('adminPledge', data, text).then(() => { toast(ok); return again(); }, (e) => toast(e.message, 'err'));
  const each = (name, fn) => box.querySelectorAll(`[data-${name}]`).forEach((b) => { b.addEventListener('click', () => fn(b, b.dataset[name])); });
  each('htold', (b, bp) => send({ op: 'told', bp, kind: at(bp).kind }, 'Saved: you contacted them.', false));
  each('hcall', (b, bp) => send({ op: 'told', bp, kind: at(bp).kind }, 'Saved: you phoned them.'));
  each('hagree', (b, bp) => send({ op: 'agree', bp, until: $('hd-' + bp).value }, 'Saved. The member sees the day in the app.'));
  each('hleave', (b, bp) => twoStep(b, () => send({ op: 'leave', bp }, 'Saved: marked as left. Give back any money paid ahead on their member page.')));
}

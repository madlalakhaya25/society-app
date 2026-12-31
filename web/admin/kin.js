// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// When the main member died (the server's kin.js): the card on the member page to let the next of kin take over, or to put that back,
// and the To do list "Main member passed away". One full admin asks, a different full admin approves (To do, Needs your approval).
// The server decides everything here again.
import { esc, fmtDate, first, nameCase, wa } from './format.js';
import { $, full } from './state.js';
import { run, toast, kv, linkOut, wireCopy, twoStep, sentToSecond, pageCheck, readFailed } from './shell.js';
import { reasonHtml } from './reasons.js';

const day = (d) => (d ? fmtDate(new Date(d + 'T12:00:00+02:00')) : '');
const nm = (x) => nameCase(`${x.name || ''} ${x.surname || ''}`.trim());
const last = (m) => (m.pastMain || []).slice(-1)[0];

/** The card at the top of the member page, '' for every other member. */
export function kinCard(m) {
  if (m.mainDeceasedAt) return `<div class="card"><h2>Main Member Passed Away</h2><p>${esc(nm(m))} passed away on ${esc(day(m.mainDeceasedAt))}${m.mainRequestNo ? ` (${esc(m.mainRequestNo)})` : ''}. Speak to the family. The next of kin can take over: the BP number, the family list, the dates and the money stay the same, and there is no new joining fee.</p>
    ${full() ? '<div id="kin-box"><p class="muted">Loading…</p></div>' : '<p class="muted">A full admin does this with the family.</p>'}</div>`;
  const p = last(m);
  if (!p) return '';
  return `<details class="card fold"${m.popia ? '' : ' open'}><summary><h2>${esc(first(m.name))} Took Over This Membership</h2></summary><p>${esc(nm(p))} passed away on ${esc(day(p.mainDeceasedAt))} (${esc(p.mainRequestNo || '')}). ${esc(nm(m))} is the main member since ${esc(fmtDate(p.at))}. Done by ${esc(p.by || '')}.</p>
    <p class="muted">The family list still says how each person was related to ${esc(nm(p))}. Ask the family, correct it, and choose a new next of kin.</p>
    ${m.popia || !full() ? '' : `<p>${esc(first(m.name))} has not signed in yet. With the link they choose their own secret code, and accept the rules and the privacy notice.</p><button class="btn" type="button" id="kin-link">Send Sign-in Link</button><div id="kin-out"></div>`}
    ${full() ? `<details><summary>The wrong person took over?</summary><p class="muted">${esc(nm(m))} goes back on the family list with their own date. The support request and the money do not change. A different full admin approves it.</p>${reasonHtml('kin-u', 'kinUndo', { label: 'Why' })}<button class="btn bad" type="button" id="kin-undo">Ask to Put It Back</button></details>` : ''}</details>`;
}

/** Wire the card. again: draw the member page again. */
export function kinWire(m, again) {
  const err = (e) => toast(e);
  const out = $('kin-out'); // this member's own, also when the answer is late
  if ($('kin-link')) $('kin-link').onclick = (ev) => twoStep(ev.target, () => run('adminMember', { bp: m.bp, op: 'link' }, 'Making a link…').then((r) => { out.innerHTML = linkOut({ wa: r.wa, text: r.text }); wireCopy(out); }, err));
  if ($('kin-undo')) $('kin-undo').onclick = () => pageCheck([['kin-u', 'reason', 'Choose why, or type it.']]) && run('adminKin', { op: 'undo', bp: m.bp, reason: $('kin-u').value }, 'Sending…').then((r) => { sentToSecond(r); again(); }, err);
  const box = $('kin-box');
  const see = () => run('adminKin', { op: 'see', bp: m.bp }, false).then((r) => { if (box.isConnected) paint(box, m, r, again); }, (e) => { if (box.isConnected) readFailed(box, e, see); });
  if (box) see();
}

function paint(box, m, r, again) {
  const k = r.kin, admin = r.wasAdmin ? '<p class="msg warn">The main member was also an admin. The owner must end that admin sign-in (Admins and PINs).</p>' : '';
  if (r.asked) { box.innerHTML = `${admin}<p class="msg">Waiting for a different full admin (Approvals, ${esc(r.asked)}).</p>`; return; }
  const who = k ? `${kv([['Next of kin', nameCase(k.name)], ['Related', k.relationship], ['Cellphone', k.cell]])}${wa(k.cell, '') ? `<a class="btn wa" href="${esc(wa(k.cell, `Sawubona ${first(k.name)}. `))}" target="_blank" rel="noopener">WhatsApp ${esc(first(k.name))}</a>` : ''}` : '';
  if (r.blocks.length) { box.innerHTML = `${admin}${who}<h3>Before Someone Can Take Over</h3>${r.blocks.map((b) => `<p class="msg warn">${esc(b)}</p>`).join('')}`; return; }
  box.innerHTML = `${admin}${who}<label class="check"><input type="checkbox" id="kin-ok"><span>I spoke to ${esc(nameCase(k.name))}. They agree to take over, and they are 18 or older.</span></label>
    ${reasonHtml('kin-r', 'kinTake', { label: 'Why' })}<button class="btn" type="button" id="kin-go">Ask to Make ${esc(first(k.name))} the Main Member</button>
    <p class="muted">A different full admin approves it. Then the old secret code stops working, and you send ${esc(first(k.name))} a sign-in link.</p>`;
  $('kin-go').onclick = () => {
    if (!$('kin-ok').checked) return toast('Speak to them first, then tick the box.', 'hint');
    if (!pageCheck([['kin-r', 'reason', 'Choose why, or type it.']])) return;
    run('adminKin', { op: 'ask', bp: m.bp, personId: k.id, agreed: true, reason: $('kin-r').value }, 'Sending…').then((x) => { sentToSecond(x); again(); }, (e) => toast(e));
  };
}

/** To do, Main member passed away (adminTodoMore kin): each row opens the member. */
export const kinTodo = (rows) => rows.map((r) => `<button class="item" type="button" data-bp="${esc(r.bp)}"><span class="nm">${esc(r.bp)} · ${esc(nameCase(r.name))}</span><span class="sub">${r.signIn ? 'Took over the membership: send them a sign-in link' : `Passed away on ${esc(day(r.died))}${r.no ? ` (${esc(r.no)})` : ''}: speak to the family about who takes over`}</span></button>`).join('');

/** The names on the card in Needs your approval (the summary has numbers only). */
export function kinAsk(x) {
  const d = x.data || {};
  if (x.kind === 'kinTakeover') return [['Main member who died', nameCase(d.late || '')], ['Takes over', nameCase(d.name || '')]];
  return x.kind === 'kinUndo' ? [['Goes back on the family list', nameCase(d.name || '')], ['Main member who died', nameCase(d.late || '')]] : [];
}

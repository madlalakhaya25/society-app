// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// To do > Payments to check > Payments recorded twice (2.22.0, was "Undo the robot's copies"; the owner's choice: "Claude prepares,
// a person approves in one tap"). Claude says which CONFIRMED payments are copies of another confirmed payment of the same member: the same bank line recorded
// twice. Only full admins see this list (the same people who can undo a payment). Every copy is ticked; the admin unticks any that
// are not copies and presses one button. First the server's dry run shows what each member will owe again (the same as undoing
// one at a time); then each ticked payment is undone with the normal undo, by this admin, with Claude's reason, and the page says
// which were undone and which were not. "Not a copy" dismisses one without undoing it. The server checks all of it again
// (admindoubles.js adminUndoRobotCopies, adminRobotUndoDismiss).
// One full admin is enough (2.22.1, the owner's decision; 2.31.0 made it wait for a second full admin; 2.34.0, the owner's trim of
// 19 Dec 2026, made it one full admin again): the admin Claude works for (the owner) may approve them too. Never a payment of the
// admin's own membership, and Claude itself never can (the server refuses both).
// 2.71.0 (the owner: "bulk select"): "Tick all / Untick all" above the list and the count on the button ("Undo 3 ticked"); the amount on
// the right of each card; the long explanation folded under "How this works". The same dry run, the same undo, one by one.
import { esc, R, fmtDate, fmtWhen, itemText } from './format.js';
import { S, $ } from './state.js';
import { run, toast, loadTodo, empty } from './shell.js';
import { askText } from './todoitems.js';
import { renderTodo } from './todo.js';
import { copyLineText, copyDryText, copyResults } from './robotread.js';
import { tickBarHtml, undoLabel, wireTicks } from './ticks.js';

/** One suggestion: ticked unless the server already says it cannot be undone (then why, in yellow). */
function copyCard(x) {
  const c = x.copy;
  const copied = c ? `${c.no} · ${R(c.amount)}${c.paidOn ? ' · paid ' + fmtDate(c.paidOn) : ''} · ${c.status === 'confirmed' ? 'confirmed' : c.status.replace(/-/g, ' ')}` : `${x.copyOf} (not found)`;
  const rows = [['Copy of', copied], ['Bank line', copyLineText(x.line)], ['Why', x.reason], ['For', (x.items || []).map(itemText).join(', ')],
    ['Suggested by', `${x.by || 'Claude'}${x.at ? ', ' + fmtWhen(new Date(x.at)) : ''}`]].filter((r) => r[1]);
  return `<div class="card cpy">
    <label class="check"><input type="checkbox" data-cpytick="${esc(x.no)}"${x.block ? ' disabled' : ' checked'}><span><span class="mhead"><span><b class="nw">${esc(x.no)}</b> · <span class="nw">${esc(x.bp)}</span></span><b class="amt">${R(x.amount)}</b></span>${x.paidOn ? `<small>Paid ${esc(fmtDate(x.paidOn))}, confirmed</small>` : ''}</span></label>
    <div class="kv">${rows.map((r) => `<b>${esc(r[0])}</b><span>${esc(r[1])}</span>`).join('')}</div>
    ${x.block ? `<p class="msg warn">${esc(x.block)}</p>` : ''}
    <button class="link inl" type="button" data-cpyno="${esc(x.no)}">Not a copy: dismiss</button></div>`;
}

/** The results of the last press, shown at the top until the admin leaves the list (todo.js clears S.copyRes). */
function resultsHtml() {
  const r = S.copyRes; if (!r) return '';
  return `<div class="card" role="status"><p class="msg ${r.failed ? 'warn' : 'ok'}">${esc(r.summary)}</p>
    ${r.lines.map((l) => `<p class="${l.ok ? '' : 'bad-t'}">${l.ok ? '✓' : '✗'} ${esc(l.text)}</p>`).join('')}</div>`;
}

/** The list: what it is, the button, then one card per suggestion. */
export function copiesHtml(list) {
  const top = resultsHtml();
  if (!list.length) return top + empty('Claude has not suggested undoing any payment.');
  const can = list.filter((x) => !x.block).length;
  return `${top}<div class="card"><p>Claude found confirmed payments that look like copies of another of the same member's payments: the same bank line recorded twice. Look at each one. Untick any that is not a copy.</p>
    <details class="mhow"><summary>How this works</summary><p>Undoing works the same as Undo on one payment: the money comes out of the money record, the credit goes down, and anything it paid is owed again. You are the one who undoes them; it goes in the log with Claude's reason. Before anything is saved you see what each member will owe again.</p></details>
    ${tickBarHtml('cpy', can, can)}${can ? `<button class="btn bad" type="button" data-cpygo="1" id="cpy-go">${undoLabel(can)}</button>` : ''}</div>
    ${list.map(copyCard).join('')}`;
}

/** The ticked payment numbers. */
const ticked = () => [...document.querySelectorAll('input[data-cpytick]')].filter((i) => i.checked && !i.disabled).map((i) => i.dataset.cpytick);

/** Keep the button's count in step with the ticks (2.71.0: and the Tick all bar). */
export function copiesWire(box) {
  wireTicks(box, 'cpy', 'input[data-cpytick]', (n) => { const b = $('cpy-go'); if (b) { b.textContent = undoLabel(n); b.disabled = !n; } });
}

/** Ask before undoing: each payment with what it changes (the dry run). Resolves to the numbers to undo, or null. */
function askCopies(dry) {
  return new Promise((resolve) => {
    const old = $('ask'); if (old) old.remove();
    const d = document.createElement('div'); d.id = 'ask';
    const go = dry.filter((r) => r.ok).map((r) => r.no);
    d.innerHTML = `<div class="askbox" role="dialog" aria-modal="true" aria-labelledby="ask-t"><h2 id="ask-t">Undo ${go.length} ${go.length === 1 ? 'payment' : 'payments'}?</h2>
      ${dry.map((r) => `<p${r.ok ? '' : ' class="bad-t"'}><b>${esc(r.no)}</b>${r.bp ? ' · ' + esc(r.bp) : ''}${r.copyOf ? ' · copy of ' + esc(r.copyOf) : ''}<br><span class="muted">${esc(copyDryText(r))}</span></p>`).join('')}
      ${go.length ? '' : '<p class="msg err">None of them can be undone here.</p>'}
      ${go.length ? `<button type="button" class="btn bad" id="ask-ok">Undo ${go.length}</button>` : ''}<button type="button" class="btn alt" id="ask-no">Cancel</button></div>`;
    document.body.appendChild(d);
    const done = (v) => { d.remove(); resolve(v); };
    if (go.length) d.querySelector('#ask-ok').onclick = () => done(go);
    d.querySelector('#ask-no').onclick = () => done(null);
    d.onclick = (e) => { if (e.target === d) done(null); };
  });
}

/** Load To do again and draw the list (the results of the press stay at the top). */
const again = () => loadTodo().then(renderTodo, (e) => toast(e.message, 'err'));

/** The button: the dry run, the admin says yes, then each ticked payment is undone (one failing does not stop the others). */
export async function copiesGo() {
  const nos = ticked();
  if (!nos.length) return toast('Tick at least one payment.');
  let dry; try { dry = await run('adminUndoRobotCopies', { nos, dryRun: true }, 'Checking…'); } catch (e) { return toast(e.message, 'err'); }
  const go = await askCopies(dry.results || []); if (!go) return;
  let res; try { res = await run('adminUndoRobotCopies', { nos: go }, 'Undoing…'); } catch (e) { return toast(e.message, 'err'); }
  S.copyRes = copyResults(res.results);
  toast(S.copyRes.summary, S.copyRes.failed ? 'err' : 'ok');
  return again();
}

/** "Not a copy": the suggestion is dismissed without undoing the payment (why, if the admin likes; kept in the log). */
export async function copyDismiss(no) {
  const note = await askText(`${no} is not a copy?`, { label: 'Why (if you like)', reasons: 'notCopy', ok: 'Not a copy: dismiss', required: false });
  if (note == null) return;
  run('adminRobotUndoDismiss', { no, note }, 'Saving…').then(() => { toast(`${no}: suggestion dismissed. Nothing was undone.`); return again(); }, (e) => toast(e.message, 'err'));
}

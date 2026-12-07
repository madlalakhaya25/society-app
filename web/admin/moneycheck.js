// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// The bank statement: the money check (2.9.0: the separate "Match bank statement" screen in To do is gone; the money check
// already marks the waiting payments it finds "in the bank", and To do confirms those in one go).
import { esc, fmtDate, R, methodLabel } from './format.js';
import { parseStatement, lineKey } from './reconcile.js';
import { recordForm } from './record.js';
import { home } from './app.js';
import { full, $ } from './state.js';
import { busy, toast, view, back, roster, run, kv } from './shell.js';
import { askSure, askText, recDeps } from './todoitems.js';
import { downloadCsv } from './members.js';

/** Every row of text in a statement PDF (read on this phone with pdf.js; nothing is uploaded). */
async function pdfRows(file) {
  busy(true);
  try {
    if (!window.pdfjsLib) {
      await new Promise((ok, bad) => { const s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js'; s.onload = ok; s.onerror = () => bad(new Error('The PDF reader could not load. Check the connection and try again.')); document.head.appendChild(s); });
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    }
    const pdf = await window.pdfjsLib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
    const out = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      const items = (await (await pdf.getPage(n)).getTextContent()).items.filter((i) => i.str && i.str.trim());
      const rows = [];
      for (const i of items) {
        const y = i.transform[5], x = i.transform[4];
        let r = rows.find((q) => Math.abs(q.y - y) < 3); if (!r) { r = { y, parts: [] }; rows.push(r); }
        r.parts.push({ x, s: i.str.trim() });
      }
      rows.sort((a, b) => b.y - a.y).forEach((r) => out.push(r.parts.sort((a, b) => a.x - b.x).map((p) => p.s).join('  ')));
    }
    return out;
  } finally { busy(false); }
}
/* ---------- money check: the bank statement against what the app records ---------- */
/** Read-only. Only "Mark as seen" saves anything (a note on each payment); the statement itself is never saved or sent. */
export async function reconcileView() {
  if (!full()) return home();
  view(`<section>${back()}<h1>Money check</h1>
    <div class="card"><p>Compare your bank statement with what the app records. Nothing changes unless you tap "Mark as seen" at the end.</p>
    <p class="muted">The statement is read on this phone. Its lines are sent to compare them with the app, and they are not saved. Use the Capitec statement PDF.</p>
    <label for="mc-f" class="mini alt" style="display:inline-flex;margin-top:8px">Choose the statement PDF</label><input id="mc-f" type="file" accept="application/pdf,.pdf" class="sr-only"></div><div id="mc-out"></div></section>`);
  $('mc-f').onchange = async () => {
    const f = $('mc-f').files[0]; if (!f) return;
    try {
      const parsed = parseStatement(await pdfRows(f));
      if (!parsed.lines.length) throw new Error('No transactions were found in that PDF.');
      // Compared on the server, where the member list is (names on the statement are matched there).
      const r = await roster('reconcile', { parsed }, 'Comparing…');
      renderMoney(r.result, parsed, r.figures);
    } catch (e) { toast(e.message); }
  };
}
/** Groups whose lines have a known member and can be recorded straight from the statement (a different admin confirms). */
const RECORDABLE = ['A', 'D'];
/** What the record-from-statement call needs for one money check line: the bank amounts identify the line on every export. */
function lineFor(x, parsed) {
  const l = parsed.lines.find((y) => lineKey(y) === x.key);
  return { bp: x.bp, amount: x.amount, date: x.date, line: x.line, amounts: l ? [l.in, l.bal] : [x.amount] };
}
const MC_GROUPS = [
  ['W', 'In the bank, waiting for a check (can be confirmed)'],
  ['A', 'In the bank, member known, not in the app'], ['B', 'Paid twice (an extra registration fee)'], ['C', 'In the bank, payer not identified'],
  ['D', 'Odd amounts'], ['E', 'In the app, not found in the bank'], ['S', 'Dealt with before'],
];
function renderMoney(res, parsed, fig) {
  const t = res.totals, c = res.cover, g = res.groups;
  const row = (label, val, extra = '') => `<div class="urow"><span>${label}</span><span><b>${val}</b>${extra}</span></div>`;
  const diff = (bank, app) => { const d = Math.round((bank - app) * 100) / 100; return d === 0 ? ' <span class="chip ok">Matches</span>' : ` <span class="chip ${d > 0 ? 'warn' : 'bad'}">${d > 0 ? 'Bank has ' + R(d) + ' more' : 'App has ' + R(-d) + ' more'}</span>`; };
  const calls = (fig.calls || []).slice(-3);
  const worklist = [].concat(...MC_GROUPS.map(([k, name]) => g[k].map((x) => [name, x.date, x.line, x.amount, x.bp, x.member, x.have, x.todo])));
  $('mc-out').innerHTML = `
    <h2 class="sec">The statement</h2><div class="card">${kv([['Period', `${fmtDate(res.from)} to ${fmtDate(res.to)}`], ['Balance when cover started', `${R(c.balanceAtCover)} (${fmtDate(c.coverFrom)})`], ['Balance now', R(c.closing)], ['Lines read', res.counts.lines]])}
      ${res.counts.unread ? `<p class="err">${res.counts.unread} line(s) could not be read exactly. Check the totals against the statement.</p>` : ''}</div>
    <h2 class="sec">Money in: bank against the app</h2><div class="card">
      ${row('Registration fees', `Bank ${R(t.bankFees)} · App ${R(t.appFees)}`, diff(t.bankFees, t.appFees))}
      ${row('Contributions (with paid ahead)', `Bank ${R(t.bankContrib)} · App ${R(t.appContrib)}`, diff(t.bankContrib, t.appContrib))}
      ${row('Everything received', `Bank ${R(t.bankIn)} · App ${R(t.appPaid + t.adminCredit)}`, diff(t.bankIn, t.appPaid + t.adminCredit))}
      <p class="muted">The app side is its confirmed payments plus ${R(t.adminCredit)} that admins added as credit. A bank line that is the fee (${R(fig.regFee)}, or ${R(fig.regFee + 5)} for a deposit) counts as a registration fee; everything else counts as contributions. ${t.unrecorded >= 0 ? `In the bank but not in the app: <b>${R(t.unrecorded)}</b>.` : `The app has <b>${R(-t.unrecorded)}</b> more than the bank.`}</p></div>
    <h2 class="sec">Since cover started (${esc(fmtDate(c.coverFrom))})</h2><div class="card">
      ${row('Balance when cover started', R(c.balanceAtCover), ' <span class="muted">money from before the claim</span>')}
      ${row('Registration fees in', R(c.feeAfter))}${row('Contributions in', R(c.contribAfter))}
      ${row('Money out', R(c.outAfter))}${row('Bank charges', R(c.feesAfter))}${row('Balance now', R(c.closing))}
      ${c.outLines.length ? `<details><summary>Money out (${c.outLines.length})</summary>${c.outLines.map((x) => `<p class="muted" style="margin:6px 0">${esc(fmtDate(x.date))} · ${esc(x.desc)} · <b>${R(x.amount)}</b></p>`).join('')}</details>` : ''}</div>
    <h2 class="sec">The claim and the advance, from the app</h2><div class="card">
      ${calls.length ? calls.map((x) => row(`${esc(x.id)}${x.open ? ' (open)' : ''}`, `${x.paid + x.fromCredit} member${x.paid + x.fromCredit === 1 ? '' : 's'} · ${R(x.amount * (x.paid + x.fromCredit))}`, ` <span class="muted">${x.paid} paid, ${x.fromCredit} from advance</span>`)).join('') : '<p class="muted">No contributions yet.</p>'}
      ${row('Contribution money in the bank', R(t.bankContrib))}
      ${row('= Paid directly for calls', R(t.appCalls))}${row('+ Advance received (paid ahead, and added by admins)', R(t.appAdvance + t.adminCredit))}
      ${row('+ Not in the app', R(Math.round((t.bankContrib - t.appCalls - t.appAdvance - t.adminCredit) * 100) / 100))}
      ${fig.advance ? `${row('Advance received, all time', R(fig.advance.receivedMember + fig.advance.receivedAdmin - fig.advance.removed))}${row('− Used on calls', R(fig.advance.used))}${row('= Still held for members', R(fig.advance.left + fig.advance.leftReturn), fig.advance.balanced ? '' : ' <span class="chip bad">Credit records differ</span>')}` : ''}</div>
    <h2 class="sec">To check</h2>${MC_GROUPS.map(([k, name]) => `<details class="card fold"${k === 'W' && g.W.length ? ' open' : ''}><summary><h2>${esc(name)} <span class="chip ${!g[k].length || k === 'S' ? 'ok' : 'warn'}">${g[k].length} · ${R(g[k].reduce((a, x) => a + x.amount, 0))}</span></h2></summary>${g[k].length ? g[k].slice(0, 150).map((x, i) => `<div class="mcrow" data-mc="${k}${i}"><p><b>${esc(x.bp)} ${esc(x.member)}</b> · ${R(x.amount)} · ${esc(fmtDate(x.date))}<br><span class="muted">${esc(x.line)}</span>${x.have ? `<br><span class="muted">App: ${esc(x.have)}</span>` : ''}<br>${esc(x.todo)}</p>${(x.could || []).length ? `<div class="could"><p class="muted">Could be (no bank line yet, similar amount, same or next day):</p>${x.could.map((c, j) => `<div class="urow"><span><b>${esc(c.no)}</b> · ${esc(c.bp)} ${esc(c.member)} · ${R(c.amount)} · ${esc(fmtDate(c.date))} · ${esc(methodLabel(c.method))}${c.time ? ` · proof ${esc(c.time)}` : ''}${c.ref ? ` · "${esc(c.ref)}"` : ''}</span><button class="mini" type="button" data-mcpair="${k}${i}:${j}">Yes, this is it</button></div>`).join('')}</div>` : ''}${k === 'S' ? (x.saved ? `<button class="link inl" type="button" data-mcundo="${k}${i}">Put back on the list</button>` : '') : k === 'W' ? '' : `<div class="mcact">${RECORDABLE.includes(k) && x.bp ? `<button class="mini" type="button" data-mcrec="${k}${i}" aria-label="Record for ${esc(x.bp)}">Record</button>` : ''}<button class="mini alt" type="button" data-mcdone="${k}${i}">Dealt with…</button></div>`}</div>`).join('') : '<p class="muted">Nothing here.</p>'}${k === 'A' && g.A.filter((x) => x.bp).length > 1 ? `<div class="mcbulk"><button class="btn" type="button" id="mc-recall">Record all ${g.A.filter((x) => x.bp).length} (${R(g.A.filter((x) => x.bp).reduce((t, x) => t + x.amount, 0))})</button><p class="muted">Each line is recorded for its member, for what they owe (oldest first) and the rest paid ahead. A different admin confirms each one in To do. A line that looks like a payment already in the app is skipped, to record by hand.</p></div>` : ''}</details>`).join('')}
    <div class="row tools"><button class="btn alt" type="button" id="mc-csv">Download the work list (Excel)</button>
    ${res.matched.length || (res.waitSeen || []).length ? `<button class="btn" type="button" id="mc-seen">Save this check (${res.matched.length + g.W.length} matched lines)</button>` : ''}</div>
    <p class="muted">"Save this check" remembers the matched lines and marks their payments as seen, so the next check only shows what is new. "Dealt with…" saves your note on one line. Nothing about the money changes.</p>`;
  $('mc-csv').onclick = () => downloadCsv('Money check', ['Group', 'Date', 'Bank line or app record', 'Amount (R)', 'BP number', 'Member', 'What the app has', 'What to do'], worklist);
  if ($('mc-seen')) $('mc-seen').onclick = async () => {
    const wait = res.waitSeen || [], nos = [...res.seen, ...wait];
    if (!(await askSure(`Remember ${res.matched.length} matched lines and mark ${nos.length} payments as seen on the statement?${wait.length ? ` ${wait.length} of them still wait for a check: To do will show they are in the bank.` : ''}`, 'Save this check'))) return;
    const lines = res.matched.map((m) => ({ key: m.key, d: m.line.d, desc: m.line.desc, amount: m.line.in, payNos: m.nos, bp: 'BP-' + String(m.n).padStart(4, '0') }));
    try {
      busy(true, 'Saving…');
      for (let i = 0; i < lines.length; i += 500) await run('adminSettleLines', { lines: lines.slice(i, i + 500) }, false);
      const r = nos.length ? await run('adminMarkSeen', { nos: nos.slice(0, 600), from: res.from, to: res.to }, false) : { marked: 0 };
      // Keep the statement's dates and balances: Home then warns about confirmed payments it did not find, and the next
      // statement is checked to carry on from this one (same balance, no days missing).
      const st = await run('adminSaveStatement', { from: res.from, to: res.to, opening: parsed.opening, closing: parsed.closing }, false).catch(() => ({ warnings: [] }));
      toast(`Saved: ${lines.length} lines remembered, ${r.marked} payments marked as seen.`); $('mc-seen').remove();
      if (st.warnings && st.warnings.length) $('mc-out').insertAdjacentHTML('afterbegin', `<div class="card warnbox" role="alert"><h2>⚠ This statement does not carry on from the last one</h2>${st.warnings.map((w) => `<p>${esc(w)}</p>`).join('')}<p class="muted">Check that no statement is missing, and that the balance was not changed.</p></div>`);
    } catch (e) { toast(e.message); } finally { busy(false); }
  };
  const item = (code) => g[code[0]][Number(code.slice(1))];
  $('mc-out').querySelectorAll('[data-mcdone]').forEach((b) => { b.onclick = async () => {
    const x = item(b.dataset.mcdone); if (!x) return;
    const note = await askText('What is this line?', { label: `${R(x.amount)} · ${x.line}. Your note is kept, and the line is not shown again.`, ok: 'Save note', value: x.bp ? x.bp + ': ' : '' });
    if (!note) return;
    run('adminSettleLines', { lines: [{ key: x.key, d: x.date, desc: x.line, amount: x.amount, bp: x.bp, note }] }, 'Saving…').then(() => { b.closest('.mcrow').innerHTML = `<p class="ok">✓ Saved: ${esc(note)}</p>`; }, (e) => toast(e.message));
  }; });
  $('mc-out').querySelectorAll('[data-mcpair]').forEach((b) => { b.onclick = () => {
    const [code, j] = b.dataset.mcpair.split(':'), x = item(code), c = x && (x.could || [])[Number(j)]; if (!c) return;
    const note = `Paired by hand with ${c.no} (${c.bp}): the bank reference is not the member's name`;
    run('adminSettleLines', { lines: [{ key: x.key, d: x.date, desc: x.line, amount: x.amount, payNos: [c.no], bp: c.bp, note }] }, 'Saving…').then(() => { b.closest('.mcrow').innerHTML = `<p class="ok">✓ ${esc(R(x.amount))} ${esc(x.line)} is ${esc(c.no)} for ${esc(c.bp)} ${esc(c.member)}.</p>`; }, (e) => toast(e.message));
  }; });
  const recorded = (row, r) => { row.innerHTML = `<p class="ok">✓ Recorded as ${esc(r.payNo)}. A different admin confirms it in To do.</p>`; };
  $('mc-out').querySelectorAll('[data-mcrec]').forEach((b) => { b.onclick = () => {
    const x = item(b.dataset.mcrec); if (!x) return;
    const box = document.createElement('div'), send = lineFor(x, parsed);
    b.closest('.mcact').replaceWith(box);
    // A preview first: what they owe and where this amount goes. Saving files it for a different admin to confirm.
    recordForm(box, { bp: x.bp, fixed: { amount: x.amount, date: x.date }, saveLabel: `Save for ${x.bp}`, done: (r) => { x.done = r.payNo; },
      save: (d) => run('adminRecordFromStatement', { ...send, items: d.items, allowDup: d.allowDup === true }, 'Saving…') }, recDeps);
  }; });
  if ($('mc-recall')) $('mc-recall').onclick = async () => {
    const todo = g.A.filter((x) => x.bp && !x.done);
    if (!todo.length) return toast('Nothing left to record here.');
    const total = todo.reduce((t, x) => t + x.amount, 0);
    if (!(await askSure(`Record ${todo.length} bank lines (${R(total)}) for the members shown? Each one waits for a different admin to confirm it.`, `Record ${todo.length}`))) return;
    let ok = 0; const skipped = [];
    busy(true, 'Recording…');
    try {
      for (const x of todo) {
        const row = $('mc-out').querySelector(`[data-mc="A${g.A.indexOf(x)}"]`);
        try { const r = await run('adminRecordFromStatement', lineFor(x, parsed), false); x.done = r.payNo; ok++; if (row) recorded(row, r); }
        catch (e) { skipped.push(x.bp); if (row) row.insertAdjacentHTML('beforeend', `<p class="err">Not recorded: ${esc(e.message)}</p>`); }
      }
    } finally { busy(false); }
    toast(`${ok} recorded for a different admin to confirm.${skipped.length ? ` ${skipped.length} skipped (${skipped.join(', ')}): see the note on each.` : ''}`);
    if ($('mc-recall') && !g.A.some((x) => x.bp && !x.done)) $('mc-recall').closest('.mcbulk').remove();
  };
  $('mc-out').querySelectorAll('[data-mcundo]').forEach((b) => { b.onclick = () => {
    const x = item(b.dataset.mcundo); if (!x) return;
    run('adminSettleLines', { undo: x.key }, 'Saving…').then(() => { b.closest('.mcrow').innerHTML = '<p class="muted">Back on the list from the next check.</p>'; }, (e) => toast(e.message));
  }; });
}

// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Check the bank statement (Money): one screen for the statement (2.10.0). The money check compares the statement with the
// app and marks the waiting payments it finds "in the bank" (To do confirms those in one go; 2.9.0 took away the separate
// "Match bank statement"), and under it sit the bank lines not linked to a member (was "Bank deposits" in More).
// 2.71.0 (the owner: "cleaner ui on the buttons and money fixes", "bulk select"): each line shows the member and date on the left and
// the amount on the right, with Record and Dealt with… as quiet links; "Record all" is the group's one filled button, at the top. Tick
// several lines in a group (or Tick all) and save one "Dealt with…" note on each: each line is saved and logged on its own, exactly as
// when it is done one by one.
// 2.72.0 (auto-linking): "Save this check" and "Yes, this is it" no longer tie a line to a payment with one tap. The server sends each
// match through the same tiers as Bank vs app: certain ones are tied by the app, the rest wait in the likely list for two admins.
// 2.72.2 (a hands-on test): "Record all" leaves out a line just marked "Dealt with…" or sent on with "Yes, this is it" (its count and
// amount follow, and it goes once fewer than 2 are left), and each line is sent with its key, so the server refuses a line that has a
// note or is tied already (named in the toast; the rest are recorded).
import { esc, fmtDate, R, methodLabel } from './format.js';
import { lineKey } from './reconcile.js';
import { recordForm } from './record.js';
import { $ } from './state.js';
import { busy, toast, run, empty } from './shell.js';
import { askSure, askText, recDeps } from './todoitems.js';
import { downloadCsv } from './members.js';
import { icon } from './ui.js';
import { tickBarHtml, dealtLabel, wireTicks, dealtLine, dealtWords, mcTickable, recallLeft, recallLabel, mcRecordSend } from './ticks.js';

/** Every row of text in a statement PDF (read on this phone with pdf.js; nothing is uploaded). */
export async function pdfRows(file) {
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
/* ---------- the line by line check: the statement against what the app records ---------- */
// 2.90.0: this was the page Check the bank statement. The file is chosen once, on Bank and fixes (bankgap.js upload), which has it
// compared on the server and calls renderMoney to draw the result in its "Line by line check" fold (#mc-out). Money in the bank not
// linked to a member (depositsBox) is on Checks on all records (fixmoney.js).
/** Groups whose lines have a known member and can be recorded straight from the statement (a different admin confirms). */
const RECORDABLE = ['A', 'D'];
/** What the record-from-statement call needs for one money check line: the bank amounts identify the line on every export, and its key
 *  lets the server refuse a line already dealt with or tied (2.72.2, ticks.js mcRecordSend). */
const lineFor = (x, parsed) => mcRecordSend(x, parsed.lines.find((y) => lineKey(y) === x.key));
/** A number or date that must not break over two lines. */
const nw = (t) => `<span class="nw">${esc(t)}</span>`;
/** A row is done (saved, recorded, put back): its words take the whole row, with no tick. */
const settle = (row, html) => { row.className = 'mcrow mrow nt'; row.innerHTML = html; };
/** One line of a group (2.71.0): its tick (when the group has several to deal with), who and when, the amount on the right, the bank's
 *  words, what the app has, what to do, "Could be" payments, and its actions as quiet links. */
function mcRow(k, x, i, ticks) {
  const tick = ticks ? `<label class="bgtick"><input type="checkbox" data-mctick="${k}${i}"><span class="sr-only">Tick this line</span></label>` : '';
  const could = (x.could || []).length ? `<div class="could"><p class="muted">Could be (no bank line yet, similar amount, same or next day):</p>${x.could.map((c, j) => `<div class="urow"><span><b>${nw(c.no)}</b> · ${esc(c.bp)} ${esc(c.member)} · ${R(c.amount)} · ${esc(fmtDate(c.date))} · ${esc(methodLabel(c.method))}${c.time ? ` · proof ${esc(c.time)}` : ''}${c.ref ? ` · "${esc(c.ref)}"` : ''}</span><button class="mini alt" type="button" data-mcpair="${k}${i}:${j}">Yes, this is it</button></div>`).join('')}</div>` : '';
  const acts = k === 'S' ? (x.saved ? `<div class="mlinks"><button class="link inl" type="button" data-mcundo="${k}${i}">Put back on the list</button></div>` : '') : k === 'W' ? ''
    : `<div class="mcact mlinks">${RECORDABLE.includes(k) && x.bp ? `<button class="link inl" type="button" data-mcrec="${k}${i}" aria-label="Record for ${esc(x.bp)}">Record</button>` : ''}<button class="link inl" type="button" data-mcdone="${k}${i}">Dealt with…</button></div>`;
  return `<div class="mcrow mrow${tick ? '' : ' nt'}" data-mc="${k}${i}">${tick}<div class="mbody"><p class="mhead"><span>${x.bp ? `<b>${nw(x.bp)} ${esc(x.member)}</b> · ` : ''}${nw(fmtDate(x.date))}</span><b class="amt">${R(x.amount)}</b></p>
    <p class="muted mdesc">${esc(x.line)}</p>${x.have ? `<p class="muted mdesc">App: ${esc(x.have)}</p>` : ''}<p class="mwhy">${esc(x.todo)}</p>${could}${acts}</div></div>`;
}
/** One group of the money check: the count and amount, "Record all" (member known), the Tick all bar with "Dealt with N ticked…" (shown
 *  once a line is ticked), the lines. */
function mcGroup(k, name, list) {
  const rows = list.slice(0, 150), ticks = mcTickable(k, rows.length), withBp = k === 'A' ? list.filter((x) => x.bp) : [];
  const all = withBp.length > 1 ? `<div class="mcbulk"><button class="btn" type="button" id="mc-recall">Record all ${withBp.length} (${R(withBp.reduce((t, x) => t + x.amount, 0))})</button>
    <details class="mhow"><summary>How Record all works</summary><p>Each line is recorded for its member, for what they owe (oldest first) and the rest paid ahead. A different admin confirms each one in To do. A line that looks like a payment already in the app is skipped, to record by hand. A line with a note ("Dealt with…") or already tied to a payment is never recorded.</p></details></div>` : '';
  const bulk = ticks ? `${tickBarHtml(`mc${k}`, rows.length)}<button class="btn alt hide" type="button" disabled data-mcdealt="${k}">${dealtLabel(0)}</button>` : '';
  return `<details class="card fold mcgrp"${k === 'W' && list.length ? ' open' : ''}><summary><h2>${esc(name)} <small class="chip ${!list.length || k === 'S' ? 'ok' : 'warn'}">${list.length} · ${R(list.reduce((a, x) => a + x.amount, 0))}</small></h2></summary>
    ${list.length ? `${all}${bulk}<div data-mcgrp="${k}">${rows.map((x, i) => mcRow(k, x, i, ticks)).join('')}</div>` : '<p class="muted">Nothing here.</p>'}</details>`;
}
const MC_GROUPS = [
  ['W', 'In the bank, waiting for a check'],
  ['A', 'In the bank, member known, not recorded'], ['B', 'Paid twice (an extra joining fee)'], ['C', 'In the bank, payer not identified'],
  ['D', 'Odd amounts'], ['E', 'In the app, not found in the bank'], ['S', 'Dealt with before'],
];
/** 2.41.0: the statement's lines with money out or a bank fee (what Fix the money, Money out books), as adminSaveOutLines takes them. */
export const outLinesOf = (parsed) => ((parsed && parsed.lines) || []).filter((l) => Number(l.out) > 0 || Number(l.fee) > 0)
  .map((l) => ({ key: lineKey(l), d: l.d, in: Number(l.in || 0), out: Number(l.out || 0), fee: Number(l.fee || 0), bal: Number(l.bal || 0), desc: String(l.desc || '').slice(0, 200) }));
/** 2.56.0: the statement as adminSaveBankLines takes it (every line, read on this phone; the server checks they add up). */
export const statementOf = (parsed) => ({ from: parsed.from, to: parsed.to, opening: parsed.opening, closing: parsed.closing, issues: parsed.issues || [],
  lines: parsed.lines.map((l) => ({ d: l.d, desc: String(l.desc || '').slice(0, 200), in: Number(l.in || 0), out: Number(l.out || 0), fee: Number(l.fee || 0), bal: Number(l.bal || 0) })) });
/** Save them (300 at a time): { saved, skipped, refused }. The statement must be saved already (the server says so if not). */
export async function saveOutLines(parsed) {
  const lines = outLinesOf(parsed), all = { saved: 0, skipped: 0, refused: [] };
  for (let i = 0; i < lines.length; i += 300) {
    const r = await run('adminSaveOutLines', { lines: lines.slice(i, i + 300) }, false);
    all.saved += r.saved || 0; all.skipped += r.skipped || 0; all.refused.push(...(r.refused || []));
  }
  return all;
}

/** Draws the check in #mc-out and wires it. Only its own buttons save anything: a note, a payment to confirm, or "Save this check". */
export function renderMoney(res, parsed, fig) {
  const t = res.totals, c = res.cover, g = res.groups;
  const row = (label, val, extra = '') => `<div class="urow"><span>${label}</span><span><b>${val}</b>${extra}</span></div>`;
  const diff = (bank, app) => { const d = Math.round((bank - app) * 100) / 100; return d === 0 ? ' <span class="chip ok">Matches</span>' : ` <span class="chip ${d > 0 ? 'warn' : 'bad'}">${d > 0 ? 'Bank has ' + R(d) + ' more' : 'App has ' + R(-d) + ' more'}</span>`; };
  const calls = (fig.calls || []).slice(-3);
  const worklist = [].concat(...MC_GROUPS.map(([k, name]) => g[k].map((x) => [name, x.date, x.line, x.amount, x.bp, x.member, x.have, x.todo])));
  $('mc-out').innerHTML = `
    <h2 class="sec">The statement</h2><div class="card">${row('Period', `${nw(fmtDate(res.from))} to ${nw(fmtDate(res.to))}`)}${row(`Balance when the society went live (${esc(fmtDate(c.coverFrom))})`, R(c.balanceAtCover))}${row('Balance now', R(c.closing))}${row('Lines read', res.counts.lines)}
      ${res.counts.unread ? `<p class="msg err">${res.counts.unread} line(s) could not be read exactly. Check the totals against the statement.</p>` : ''}</div>
    <details class="card fold"><summary><h2>Money in: bank against the app</h2></summary>
      ${row('Joining fees', `Bank ${R(t.bankFees)} · App ${R(t.appFees)}`, diff(t.bankFees, t.appFees))}
      ${row('Contributions (with paid ahead)', `Bank ${R(t.bankContrib)} · App ${R(t.appContrib)}`, diff(t.bankContrib, t.appContrib))}
      ${row('Everything received', `Bank ${R(t.bankIn)} · App ${R(t.appPaid + t.adminCredit)}`, diff(t.bankIn, t.appPaid + t.adminCredit))}
      <p class="muted">The app side is its confirmed payments plus ${R(t.adminCredit)} that admins added as credit. A bank line that is the fee (${R(fig.regFee)}, or ${R(fig.regFee + 5)} for a deposit) counts as a joining fee; everything else counts as contributions. ${t.unrecorded >= 0 ? `In the bank but not in the app: <b>${R(t.unrecorded)}</b>.` : `The app has <b>${R(-t.unrecorded)}</b> more than the bank.`}</p></details>
    <details class="card fold"><summary><h2>Since going live <small class="muted nw">${esc(fmtDate(c.coverFrom))}</small></h2></summary>
      ${row('Balance when the society went live', R(c.balanceAtCover), ' <span class="muted">money from before then</span>')}
      ${row('Joining fees in', R(c.feeAfter))}${row('Contributions in', R(c.contribAfter))}
      ${row('Money out', R(c.outAfter))}${row('Bank charges', R(c.feesAfter))}${row('Balance now', R(c.closing))}
      ${c.outLines.length ? `<details><summary>Money out (${c.outLines.length})</summary>${c.outLines.map((x) => `<p class="muted" style="margin:8px 0">${esc(fmtDate(x.date))} · ${esc(x.desc)} · <b>${R(x.amount)}</b></p>`).join('')}</details>` : ''}</details>
      ${outLinesOf(parsed).length ? `<div class="card"><button class="btn alt" type="button" id="mc-outsave">Save the money-out lines (${outLinesOf(parsed).length})</button><details class="mhow"><summary>How this works</summary><p>For Checks on all records, Money out not in the ledger: a note of what left the bank (costs, bank charges, payments to families), so the costs and charges can be booked in the ledger there. A line already saved is left as it is; nothing about the money changes.</p></details></div>` : ''}
    <details class="card fold"><summary><h2>Contributions and money paid ahead</h2></summary>
      ${calls.length ? calls.map((x) => row(`${esc(x.id)}${x.open ? ' (open)' : ''}`, `${x.paid + x.fromCredit} member${x.paid + x.fromCredit === 1 ? '' : 's'} · ${R(x.amount * (x.paid + x.fromCredit))}`, ` <span class="muted">${x.paid} paid, ${x.fromCredit} from money paid ahead</span>`)).join('') : '<p class="muted">No contributions yet.</p>'}
      ${row('Contribution money in the bank', R(t.bankContrib))}
      ${row('= Paid straight to contributions', R(t.appCalls))}${row('+ Money paid ahead (by members, and added by admins)', R(t.appAdvance + t.adminCredit))}
      ${row('+ Not in the app', R(Math.round((t.bankContrib - t.appCalls - t.appAdvance - t.adminCredit) * 100) / 100))}
      ${fig.advance ? `${row('Money paid ahead, all time', R(fig.advance.receivedMember + fig.advance.receivedAdmin + (fig.advance.helpBack || 0) - fig.advance.removed - (fig.advance.helped || 0)))}${fig.advance.early ? row('− Kept for Help to finish (early help)', R(fig.advance.early)) : ''}${row('− Used on contributions', R(fig.advance.used))}${row('= Still held for members', R(fig.advance.left + fig.advance.leftReturn), fig.advance.balanced ? '' : ' <span class="chip bad">Credit records differ</span>')}` : ''}</details>
    <h2 class="sec">To check</h2>${MC_GROUPS.map(([k, name]) => mcGroup(k, name, g[k])).join('')}
    <div class="card">${res.matched.length || (res.waitSeen || []).length ? `<button class="btn" type="button" id="mc-seen">Save this check (${res.matched.length + g.W.length} matched lines)</button>` : ''}
    <button class="btn alt" type="button" id="mc-csv">Download the work list (Excel)</button>
    <details class="mhow"><summary>How this works</summary><p>"Save this check" keeps every line of the statement (for admins only), marks the payments as seen, and sends the matched lines on: the certain ones are tied by the app, the rest wait in the list, under Match to a payment (no line is tied with one tap any more). The next check only shows what is new. "Dealt with…" saves your note on a line (tick several to save the same note on each). Nothing about the money changes.</p></details></div>`;
  $('mc-csv').onclick = () => downloadCsv('Bank statement check', ['Group', 'Date', 'Bank line or app record', 'Amount (R)', 'BP number', 'Member', 'What the app has', 'What to do'], worklist);
  if ($('mc-seen')) $('mc-seen').onclick = async () => {
    const wait = res.waitSeen || [], nos = [...res.seen, ...wait];
    if (!(await askSure(`Keep the statement, send ${res.matched.length} matched lines on (certain ones are tied by the app, the rest wait for two admins) and mark ${nos.length} payments as seen?${wait.length ? ` ${wait.length} of them still wait for a check: To do will show they are in the bank.` : ''}`, 'Save this check'))) return;
    const lines = res.matched.map((m) => ({ key: m.key, d: m.line.d, desc: m.line.desc, amount: m.line.in, payNos: m.nos, bp: 'BP-' + String(m.n).padStart(4, '0') }));
    const over = []; // 2.48.0: lines tied to payments worth more than the bank shows: not saved, listed below
    const tiers = { tied: 0, suggested: 0, already: 0, notSaved: 0 }; // 2.72.0: what the tiers did with the matches
    // 2.56.0: every line of the statement is kept first (Bank vs app). Refused when the lines do not add up from the opening to the
    // closing balance: then its lines are not kept (Bank vs app says so), and only the matched lines and the dates are saved, as before.
    let st, notKept = '';
    try { busy(true, 'Saving…'); st = await run('adminSaveBankLines', { statement: statementOf(parsed) }, false); } catch (e) {
      notKept = e.message;
      st = await run('adminSaveStatement', { from: res.from, to: res.to, opening: parsed.opening, closing: parsed.closing }, false).catch(() => ({ warnings: [] }));
    } finally { busy(false); }
    if (notKept) $('mc-out').insertAdjacentHTML('afterbegin', `<div class="card warnbox" role="alert"><h2 class="hic">${icon('warn')}The statement's lines were not kept</h2><p>${esc(notKept)}</p><p class="muted">The matched lines are still saved. Download the statement from the bank again and choose it here.</p></div>`);
    try {
      busy(true, 'Saving…');
      for (let i = 0; i < lines.length; i += 500) {
        const s = await run('adminSettleLines', { lines: lines.slice(i, i + 500) }, false);
        over.push(...(s.over || []));
        for (const k of Object.keys(tiers)) tiers[k] += Number(s[k] || 0);
      }
      const r = nos.length ? await run('adminMarkSeen', { nos: nos.slice(0, 600), from: res.from, to: res.to }, false) : { marked: 0 };
      // The statement's dates and balances were kept with its lines above (adminSaveBankLines, or adminSaveStatement when the lines were
      // refused): the next statement is checked to carry on from this one (same balance, no days missing).
      // 2.41.0: and its money-out lines, for Fix the money (a line already saved is left as it is).
      const out = await saveOutLines(parsed).catch(() => null);
      const appTied = (st.tied || 0) + tiers.tied;
      toast(`Saved: ${appTied} tied by the app, ${tiers.suggested} waiting in the likely list for two admins, ${r.marked} payments marked as seen${out && out.saved ? `, ${out.saved} money-out lines kept` : ''}. See the list for the rest.`); $('mc-seen').remove();
      if (tiers.suggested || tiers.notSaved) $('mc-out').insertAdjacentHTML('afterbegin', `<div class="card"><h2 style="margin-top:0">${tiers.suggested} ${tiers.suggested === 1 ? 'match waits' : 'matches wait'} for two admins</h2><p>The money check no longer ties a line with one tap. ${appTied} ${appTied === 1 ? 'line was' : 'lines were'} certain and tied by the app. The rest are in the list, Match to a payment, marked "From the money check": tick the right ones and tap Tie the ticked ones. A different full admin approves.</p>${tiers.notSaved ? `<p class="muted">${tiers.notSaved} could not be sent: the statement's lines were not kept. Choose the statement again first.</p>` : ''}<button class="btn" type="button" data-go="bankgap" data-tab="match">Read the list again</button></div>`);
      if (over.length) $('mc-out').insertAdjacentHTML('afterbegin', `<div class="card warnbox" role="alert"><h2 class="hic">${icon('warn')}${over.length} line${over.length === 1 ? '' : 's'} not saved: the payments are more than the bank shows</h2>${over.slice(0, 50).map((o) => `<p>${esc(o.why)}</p>`).join('')}<p class="muted">Correct the amount of the payment, or tie the line to the right payment. They stay on the list.</p></div>`);
      if (st.warnings && st.warnings.length) $('mc-out').insertAdjacentHTML('afterbegin', `<div class="card warnbox" role="alert"><h2 class="hic">${icon('warn')}This statement does not carry on from the last one</h2>${st.warnings.map((w) => `<p>${esc(w)}</p>`).join('')}<p class="muted">Check that no statement is missing, and that the balance was not changed.</p></div>`);
    } catch (e) { toast(e.message, 'err'); } finally { busy(false); }
  };
  if ($('mc-outsave')) $('mc-outsave').onclick = async () => {
    try {
      busy(true, 'Saving…');
      const r = await saveOutLines(parsed);
      toast(`${r.saved} money-out lines saved${r.skipped ? `, ${r.skipped} already saved` : ''}${r.refused.length ? `; ${r.refused.length} not saved: ${r.refused[0].why}` : ''}. Write them down in Checks on all records, Money out not in the ledger.`, r.refused.length ? 'err' : undefined);
      if (r.saved || r.skipped) $('mc-outsave').remove();
    } catch (e) { toast(e.message, 'err'); } finally { busy(false); }
  };
  const item = (code) => g[code[0]][Number(code.slice(1))];
  // The Tick all bars, and "Record all" (2.72.2: only the lines still to record), counted again after a line is done.
  const paintRecall = () => {
    const b = $('mc-recall'); if (!b) return;
    const words = recallLabel(recallLeft(g.A), R);
    if (words) b.textContent = words; else b.closest('.mcbulk').remove();
  };
  const draws = [paintRecall], redraw = () => draws.forEach((d) => d());
  $('mc-out').querySelectorAll('[data-mcdone]').forEach((b) => { b.onclick = async () => {
    const x = item(b.dataset.mcdone); if (!x) return;
    const note = await askText('What is this line?', { label: `${R(x.amount)} · ${x.line}. Your note is kept, and the line is not shown again.`, ok: 'Save note', value: x.bp ? x.bp + ': ' : '' });
    if (!note) return;
    run('adminSettleLines', { lines: [dealtLine(x, note)] }, 'Saving…').then(() => { x.noted = note; settle(b.closest('.mcrow'), `<p class="msg ok">Saved: ${esc(note)}</p>`); redraw(); }, (e) => toast(e.message, 'err'));
  }; });
  // 2.71.0: Tick all in a group, and one "Dealt with…" note saved on each ticked line, one call per line (each saved and logged on its
  // own, as when it is done one by one; one that fails does not stop the others and keeps its tick).
  $('mc-out').querySelectorAll('[data-mcgrp]').forEach((grp) => {
    const k = grp.dataset.mcgrp, card = grp.closest('details'), btn = card.querySelector(`[data-mcdealt="${k}"]`);
    if (!btn) return;
    draws.push(wireTicks(card, `mc${k}`, '[data-mctick]', (n) => { btn.textContent = dealtLabel(n); btn.disabled = !n; btn.classList.toggle('hide', !n); }));
    btn.onclick = async () => {
      const boxes = [...card.querySelectorAll('[data-mctick]')].filter((c) => c.checked), list = boxes.map((c) => item(c.dataset.mctick)).filter(Boolean);
      if (!list.length) return toast('Tick the lines first.', 'err');
      const total = list.reduce((t, x) => t + x.amount, 0);
      const note = await askText(`What are these ${list.length} lines?`, { label: `${list.length} lines, ${R(total)}. The same note is kept on each line, and they are not shown again.`, ok: `Save the note on ${list.length}` });
      if (!note) return;
      let ok = 0; const failed = [];
      busy(true, 'Saving…');
      try {
        for (const [j, x] of list.entries()) {
          try { await run('adminSettleLines', { lines: [dealtLine(x, note)] }, false); ok++; x.noted = note; settle(boxes[j].closest('.mcrow'), `<p class="msg ok">Saved: ${esc(note)}</p>`); }
          catch (e) { failed.push(e.message); }
        }
      } finally { busy(false); }
      toast(dealtWords(ok, failed), failed.length ? 'err' : undefined);
      redraw();
    };
  });
  $('mc-out').querySelectorAll('[data-mcpair]').forEach((b) => { b.onclick = () => {
    const [code, j] = b.dataset.mcpair.split(':'), x = item(code), c = x && (x.could || [])[Number(j)]; if (!c) return;
    const note = `Paired by hand with ${c.no} (${c.bp}): the bank reference is not the member's name`;
    // 2.72.0: sent through the tiers: tied by the app when certain, otherwise to the likely list (two admins). Never one tap.
    run('adminSettleLines', { lines: [{ key: x.key, d: x.date, desc: x.line, amount: x.amount, payNos: [c.no], bp: c.bp, note }] }, 'Saving…').then((r) => {
      if (r.over && r.over.length) return toast(`${r.over[0].why} Nothing was sent. If the rest came in on another bank line, tick the lines in the list and record them as one payment.`, 'err');
      if (r.notSaved) return toast('The statement\'s lines are not kept yet: tap Save this check, then try again.', 'err');
      x.done = x.done || 'paired'; // tied, sent to the likely list, or tied to something else: never recorded again by Record all
      settle(b.closest('.mcrow'), r.tied || r.already ? `<p class="msg ok">${esc(R(x.amount))} is ${esc(c.no)} for ${esc(c.bp)}: tied by the app (certain).</p>`
        : r.busy ? '<p class="msg err">This bank line is already tied to another payment. See the list.</p>'
          : `<p class="msg ok">Sent to the list, Match to a payment: ${esc(c.no)} for ${esc(c.bp)}. Tick it there; a different full admin approves.</p>`); redraw();
    }, (e) => toast(e.message, 'err'));
  }; });
  const recorded = (row, r) => { settle(row, `<p class="msg ok">Recorded as ${esc(r.payNo)}. A different admin confirms it in To do.</p>`); redraw(); };
  $('mc-out').querySelectorAll('[data-mcrec]').forEach((b) => { b.onclick = () => {
    const x = item(b.dataset.mcrec); if (!x) return;
    const box = document.createElement('div'), send = lineFor(x, parsed), save = withSecond('adminRecordFromStatement');
    b.closest('.mcact').replaceWith(box);
    // A preview first: what they owe and where this amount goes. Saving files it for a different admin to confirm.
    recordForm(box, { bp: x.bp, fixed: { amount: x.amount, date: x.date }, saveLabel: `Save for ${x.bp}`, done: (r) => { x.done = r.payNo; redraw(); },
      save: (d) => save({ ...send, items: d.items, allowDup: d.allowDup === true }) }, recDeps);
  }; });
  if ($('mc-recall')) $('mc-recall').onclick = async () => {
    const todo = recallLeft(g.A); // 2.72.2: never a line just marked "Dealt with…" or sent on with "Yes, this is it"
    if (!todo.length) return toast('Nothing left to record here.');
    const total = todo.reduce((t, x) => t + x.amount, 0);
    if (!(await askSure(`Record ${todo.length} bank lines (${R(total)}) for the members shown? Each one waits for a different admin to confirm it.`, `Record ${todo.length}`))) return;
    let ok = 0; const skipped = [];
    busy(true, 'Recording…');
    try {
      for (const x of todo) {
        const row = $('mc-out').querySelector(`[data-mc="A${g.A.indexOf(x)}"]`);
        try { const r = await run('adminRecordFromStatement', lineFor(x, parsed), false); x.done = r.payNo; ok++; if (row) recorded(row, r); }
        catch (e) { skipped.push(x.bp); x.skip = true; if (row) (row.querySelector('.mbody') || row).insertAdjacentHTML('beforeend', `<p class="msg err">Not recorded: ${esc(e.message)}</p>`); }
      }
    } finally { busy(false); }
    toast(`${ok} recorded for a different admin to confirm.${skipped.length ? ` ${skipped.length} not recorded (${skipped.join(', ')}): see the note on each.` : ''}`, skipped.length ? 'err' : undefined);
    redraw();
  };
  $('mc-out').querySelectorAll('[data-mcundo]').forEach((b) => { b.onclick = () => {
    const x = item(b.dataset.mcundo); if (!x) return;
    run('adminSettleLines', { undo: x.key }, 'Saving…').then(() => { settle(b.closest('.mcrow'), '<p class="muted">Back on the list from the next check.</p>'); }, (e) => toast(e.message, 'err'));
  }; });
}

/**
 * Saves money from a bank line. When the same date and amount is already here, the server says what it found and stops: the admin
 * says why it is a second bank line, or cancels. Asked once for each form (the answer is sent again after "Save it anyway?").
 */
export function withSecond(call) {
  let secondWhy = '';
  return async (data) => {
    const send = () => run(call, { ...data, ...(secondWhy ? { secondWhy } : {}) }, 'Saving…');
    try { return await send(); } catch (e) {
      if (!/^Same date and amount/.test(e.message) || secondWhy) throw e;
      const why = await askText('Is this a second bank line?', { label: e.message, ok: 'It is a second line' });
      if (!why) throw new Error('Nothing was saved.');
      if (why.trim().length < 10) throw new Error('Say why in at least 10 letters. Nothing was saved.');
      secondWhy = why.trim();
      return send();
    }
  };
}

/* ---------- money in the bank not linked to a member (was "Bank deposits" in More) ---------- */
const DEP_SHOWN = 5;
/** The bank lines we could not tie to a member. Linking one files a payment to check, and a different admin confirms it. */
export async function depositsBox(all = false) {
  let r;
  try { r = await run('adminDeposits', {}, false); } catch (e) { r = null; }
  const box = $('dep'); if (!box) return;
  if (!r) { box.innerHTML = '<h2 class="sec">Money in the bank not linked to a member</h2><p class="msg err">Could not load. Please try again.</p><button class="btn alt" type="button" id="dp-again">Try again</button>'; $('dp-again').onclick = () => depositsBox(all); return; }
  // 2.90.0: a row like the ones of the statement: what is wrong and the amount, opened in place to its facts and its two buttons.
  const card = (d) => `<div class="bxr dep"><details class="bxd"><summary><span class="bxt">Not linked to a member<small>${esc(fmtDate(d.date))} · ${esc(d.desc)}</small></span><b class="amt">${esc(R(d.amount))}</b></summary><div class="bxbody"><div class="fix"><dl class="kv"><dt>Bank line</dt><dd>${esc(fmtDate(d.date))} · ${esc(R(d.amount))} in</dd><dt>Reference</dt><dd>${esc(d.desc)}</dd>${d.hint ? `<dt>Could be</dt><dd>${esc(d.hint)}</dd>` : ''}${d.was ? `<dt>Before</dt><dd>It was recorded as ${esc(d.was)}, which was rejected or undone. Link it to the right member.</dd>` : ''}</dl></div>
    <div class="dupact bxacts"><button class="btn sm" type="button" data-link="${esc(d.id)}">Link to member</button>
    <button class="btn alt sm" type="button" data-aside="${esc(d.id)}">Not a member payment</button></div></div></details></div>`;
  const shown = all ? r.open : r.open.slice(0, DEP_SHOWN);
  box.innerHTML = `<h2 class="sec">Money in the bank not linked to a member <small>${r.open.length}</small></h2>
    <p class="muted">Money on the bank statement that we could not tie to a member: ${R(r.total)} waiting, ${r.done} dealt with. Linking one files a payment to check, and a different admin confirms it.</p>
    ${r.open.length ? `<div class="card bxlist">${shown.map(card).join('')}</div>` : empty('Nothing is waiting.')}
    ${r.open.length > shown.length ? `<button class="btn alt" type="button" id="dp-all">Show ${r.open.length - shown.length} more</button>` : ''}
    <details class="card fold"><summary><h2>Add a deposit</h2></summary>
      <label>Date<input id="dp-d" type="date"></label><label>Amount (R)<input id="dp-a" inputmode="decimal"></label>
      <label>Description (as on the statement)<input id="dp-t" maxlength="120"></label><button class="btn" type="button" id="dp-go">Add</button></details>`;
  const again = () => depositsBox(all);
  if ($('dp-all')) $('dp-all').onclick = () => depositsBox(true);
  box.querySelectorAll('[data-link]').forEach((b) => { b.onclick = () => {
    const id = b.dataset.link, d = r.open.find((x) => x.id === id); if (!d) return;
    const f = document.createElement('div'), save = withSecond('adminDepositAssign'); b.replaceWith(f);
    recordForm(f, { askBp: true, fixed: { amount: d.amount, date: d.date }, saveLabel: 'Link to this member',
      save: (x) => save({ id, bp: x.bp, items: x.items, allowDup: x.allowDup === true }), done: () => setTimeout(again, 1500) }, recDeps);
    f.querySelector('input').focus();
  }; });
  box.querySelectorAll('[data-aside]').forEach((b) => { b.onclick = async () => {
    const reason = await askText('Set this deposit aside', { label: 'Why? (kept in the activity log)', reasons: 'aside', ok: 'Set aside' }); if (!reason) return;
    run('adminDepositAssign', { id: b.dataset.aside, ignore: true, reason }, 'Saving…').then(() => { toast('Set aside'); again(); }, (e) => toast(e.message, 'err'));
  }; });
  $('dp-go').onclick = () => withSecond('adminDepositAdd')({ date: $('dp-d').value, amount: Number($('dp-a').value), desc: $('dp-t').value }).then(() => { toast('Added'); again(); }, (e) => toast(e.message, 'err'));
}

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
// 2.92.4 (one statement, one list): what is left here is the reading of a statement PDF, the statement as the server takes it, the
// second-bank-line question (withSecond) and the bank lines not linked to a member. The line by line check, with its Record all, Tick
// all, "Dealt with…" and "Save this check", is gone: This statement (bankgap.js) has every line with its own buttons.
import { esc, fmtDate, R } from './format.js';
import { lineKey } from './reconcile.js';
import { recordForm } from './record.js';
import { $ } from './state.js';
import { busy, toast, run, empty } from './shell.js';
import { askText, recDeps } from './todoitems.js';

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
/* ---------- the statement as the server takes it ---------- */
// 2.90.0: this was the page Check the bank statement. 2.92.4 (one statement, one list): its line by line check is gone. The file is
// chosen once, on Bank and fixes (bankgap.js upload), and This statement is the one list of its lines; the totals and the work list are
// its Totals and Excel fold (stmttotals.js). "Save this check" was removed (the owner's decision of 26 Dec 2026): bank proof for a
// confirmed payment comes only from a tie two admins make. Money in the bank not linked to a member (depositsBox) is on Checks on all
// records (fixmoney.js).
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

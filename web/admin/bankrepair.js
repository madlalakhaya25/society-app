// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.40.0: Repair tools > Advanced (super admins): "Bank lines: move and undo (checked again)", the bulk bank-line repair
// (supabase/functions/api/lib/bankrepair.js and adminbankrepair.js). Claude suggests rows; this checks every open row again on the
// server now (nothing is saved): OK, by hand (with why) or gone. Then one Why and Send for approval for all OK rows: a different
// full admin approves it in More > Other tasks > Needs a second admin. A row can be dropped (with why). Only payment, BP and line
// numbers, dates and amounts are shown, never names or a bank line's words. Only format.js is imported, so the words can be
// tested; pictures.js passes the page tools to wireBankRepair.
import { esc, R } from './format.js';

export const TITLE = 'Bank lines: move and undo (checked again)';

/** The part of the Advanced fold (super admins only; the server checks again). */
export const bankRepairHtml = () => `<h2 style="margin-top:24px">${esc(TITLE)}</h2>
  <p>For the nightly check "Confirmed payments seen in the bank". Claude suggests, for each payment it can explain: move one bank line that is tied to the wrong payment, or undo a payment that is the same money as another payment or as credit added by hand. Check them first: each is checked again now, and nothing is saved. Then send all the OK ones for approval with one reason. A different full admin approves it in More, Other tasks, Needs a second admin. An undo is the normal undo: when it cannot be done (for example the credit is already used), the row says "by hand". Super admins only.</p>
  <button class="btn alt" type="button" id="t-bk">Check bank line repairs</button><div id="t-bkr"></div>`;

/** One row in a line (pure). */
export function rowLine(x) {
  const bits = [x.id, x.words + (x.bp ? ` (${x.bp})` : '')];
  if (x.kind === 'undo' && x.took != null) bits.push(`credit down ${R(x.took)}${(x.owes || []).length ? ` · owed again: ${x.owes.join(', ')}` : ''}${(x.holdsBack || []).length ? ` · on hold again: ${x.holdsBack.join(', ')}` : ''}`);
  if (x.notSeen) bits.push(`${x.fromPayNo} is then not seen in the bank`);
  if (x.why) bits.push(x.why);
  if (x.evidence) bits.push(`Evidence: ${x.evidence}`);
  return bits.join(' · ');
}

/** What the check found, in lines (pure: tested). r: adminBankRepair's answer with dryRun. */
export function bankRepairText(r) {
  const ok = r.okRows || [], hand = r.hand || [], gone = r.gone || [];
  const moves = ok.filter((x) => x.kind === 'move').length, undos = ok.length - moves;
  return {
    ok: ok.map(rowLine), hand: hand.map(rowLine), gone: gone.map(rowLine),
    head: ok.length ? `${ok.length} ${ok.length === 1 ? 'row is' : 'rows are'} OK: ${moves} bank ${moves === 1 ? 'line' : 'lines'} to move, ${undos} ${undos === 1 ? 'payment' : 'payments'} to undo.` : 'Nothing to send: no row is OK now.',
    later: r.later ? `${r.later} more OK rows after these are approved: check again then.` : '',
  };
}

function paint(r, page) {
  const { $, toast, twoStep, run, sentToSecond } = page;
  const x = bankRepairText(r);
  // Every open row can be dropped (a dropped one shows under Gone without a button), so Claude can look at it again.
  const dropBtn = (y) => (/^dropped by /.test(y.why || '') ? '' : ` <button class="btn alt" type="button" data-brdrop="${esc(y.id)}">Drop</button>`);
  const list = (rows, lines) => `<ul class="mclist">${rows.map((y, i) => `<li>${esc(lines[i])}${dropBtn(y)}</li>`).join('')}</ul>`;
  const ask = (r.okRows || []).length && !r.waiting
    ? `<label for="t-bkw">Why (kept in the log)</label><input id="t-bkw" placeholder="Nightly bank check: lines tied to the wrong payment, copies" autocomplete="off"><button class="btn" type="button" id="t-bks">Send for approval</button>` : '';
  $('t-bkr').innerHTML = `<div class="card"><p><b>${esc(x.head)}</b></p>${x.ok.length ? list(r.okRows, x.ok) : ''}${x.later ? `<p class="muted">${esc(x.later)}</p>` : ''}
    ${x.hand.length ? `<h3>By hand (${x.hand.length})</h3>${list(r.hand, x.hand)}` : ''}
    ${x.gone.length ? `<h3>Gone: dropped, or the records changed (${x.gone.length})</h3>${list(r.gone, x.gone)}` : ''}
    ${r.waiting ? `<p class="msg">Already waiting for a second admin (${esc(r.waiting)}): More, Other tasks, Needs a second admin.</p>` : ''}${ask}</div>`;
  $('t-bkr').querySelectorAll('[data-brdrop]').forEach((b) => { b.onclick = () => {
    const why = (window.prompt(`Drop ${b.dataset.brdrop}? Why (kept in the log)`) || '').trim();
    if (why.length < 3) return toast('Say why (it is kept in the log).');
    run('adminBankRepairDrop', { id: b.dataset.brdrop, reason: why }, 'Dropping…').then(() => { toast('Dropped'); check(page); }, (e) => toast(e.message, 'err'));
  }; });
  const s = $('t-bks');
  if (s) s.onclick = () => {
    const why = $('t-bkw').value.trim();
    if (why.length < 3) return toast('Say why (it is kept in the log).');
    twoStep(s, () => run('adminBankRepair', { reason: why }, 'Sending…').then((a) => {
      sentToSecond(a);
      $('t-bkr').innerHTML = `<div class="card"><p class="msg ok">Sent to a second admin (${esc(a.no || '')}). Nothing has changed yet.</p><p class="muted">When a different full admin has approved it, tap Check again: the rows done are gone from the list. Then run the money check.</p></div>`;
    }, (e) => toast(e.message, 'err')));
  };
}

function check(page) {
  return page.run('adminBankRepair', { dryRun: true }, 'Checking…').then((r) => paint(r, page), (e) => page.toast(e.message, 'err'));
}

/** Wire the Check button (after the page is drawn). page: { S, $, toast, twoStep, run, sentToSecond } from pictures.js. */
export function wireBankRepair(page) {
  const b = page.$('t-bk'); if (!b || !page.S.me) return;
  b.onclick = () => check(page);
}

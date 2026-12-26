// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.58.0, Bank vs app R2: the fix buttons inside the groups, wired (what they show is in bankfix.js). Each one asks first, says what
// happens and who must still approve, and then calls the server, which checks everything again: one line split across members, 2 to 4
// lines as one payment, park and unpark, restore (super admin), reject or correct money out, a paid date to the bank date (super
// admin), and the bank line keys once (super admin). A different admin confirms every payment recorded here, and a different full
// admin approves a restore, a tie to a confirmed payment and every change to money out. Full admins only (the page is theirs).
// 2.71.0: "Record each for its member": ticked lines that each show a member, each recorded for that member with the same call as the
// row's own Record (adminRecordFromStatement, no items: what they owe, oldest first, the rest paid ahead), one after the other. Each is
// its own payment a different admin confirms, as the money check's "Record all"; a line the server stops (it looks like a payment
// already in the app, or it is tied already) is skipped and named, to record by hand.
import { esc, R } from './format.js';
import { $, superAdmin } from './state.js';
import { run, toast, sentToSecond, busy } from './shell.js';
import { askSure, askText } from './todoitems.js';
import { askRestore } from './super.js';
import { rr, day, splitSum, splitRowHtml, outLines, otherNo, keysWords, eachHasMember, eachSend, eachWords, MAX_SPLIT, MAX_GROUP } from './bankfix.js';

/** A bottom sheet with a form (as askText): resolves to what read() gives on OK (a falsy value keeps it open), or null. */
function sheet(title, body, { ok = 'Save', danger = false, read, wire } = {}) {
  return new Promise((resolve) => {
    const old = $('ask'); if (old) old.remove();
    const d = document.createElement('div'); d.id = 'ask';
    d.innerHTML = `<div class="askbox" role="dialog" aria-modal="true" aria-labelledby="ask-t"><h2 id="ask-t">${esc(title)}</h2>${body}<p class="msg err hide" id="ask-e" role="alert"></p>
      <button type="button" class="btn${danger ? ' bad' : ''}" id="ask-ok">${esc(ok)}</button><button type="button" class="btn alt" id="ask-no">Cancel</button></div>`;
    document.body.appendChild(d);
    const done = (v) => { document.removeEventListener('keydown', key, true); d.remove(); resolve(v); };
    const key = (e) => { if (e.key === 'Escape') { e.preventDefault(); done(null); } };
    document.addEventListener('keydown', key, true);
    const err = (m) => { const e = d.querySelector('#ask-e'); e.textContent = m; e.classList.toggle('hide', !m); };
    d.querySelector('#ask-ok').onclick = () => { const v = read ? read(d, err) : true; if (v) done(v); };
    d.querySelector('#ask-no').onclick = () => done(null);
    d.onclick = (e) => { if (e.target === d) done(null); };
    if (wire) wire(d, err);
    const first = d.querySelector('input,select,textarea'); if (first) first.focus();
  });
}
/** Sends, and when the server warns of a possible duplicate, asks once and sends again with allowDup. */
async function sendDup(call, data, text) {
  try { return await run(call, data, text); } catch (e) {
    if (!/Possible duplicate/.test(e.message)) throw e;
    if (!(await askSure(`${e.message} Save it anyway?`, 'Save it anyway'))) throw new Error('Nothing was saved.');
    return run(call, { ...data, allowDup: true }, text);
  }
}
const line = (x) => `${rr(Math.abs(x.amount))} · ${esc(day(x.d))}${x.desc ? `<br><span class="muted">${esc(x.desc)}</span>` : ''}`;

/** One bank line for several members: a BP number and an amount each; the amounts must add up to the line. */
async function split(x, again) {
  const total = Math.round(x.line.in * 100);
  let n = 2;
  const parts = await sheet(`Split ${rr(total)} across members`, `<p>${line(x)}</p>
    <p class="muted">One transfer for several members. Each member gets a payment for their share, waiting for a different admin to confirm it. The shares must add up to ${rr(total)}.</p>
    <div id="bs-rows">${splitRowHtml(0)}${splitRowHtml(1)}</div><button type="button" class="btn alt" id="bs-more">Add a member</button><p class="msg" id="bs-left" role="status"></p>`, {
    ok: 'Record the payments',
    wire: (d) => {
      const paint = () => { const s = splitSum(total, rows(d)); d.querySelector('#bs-left').textContent = s.ok ? `Adds up to ${rr(total)}.` : s.error; d.querySelector('#bs-left').className = `msg ${s.ok ? 'ok' : 'warn'}`; };
      d.querySelector('#bs-rows').oninput = paint;
      d.querySelector('#bs-more').onclick = () => { if (n >= MAX_SPLIT) return; d.querySelector('#bs-rows').insertAdjacentHTML('beforeend', splitRowHtml(n)); n += 1; d.querySelector(`#bs-b${n - 1}`).focus(); if (n >= MAX_SPLIT) d.querySelector('#bs-more').disabled = true; };
      paint();
    },
    read: (d, err) => { const s = splitSum(total, rows(d)); if (!s.ok) { err(s.error); return null; } return s.rows; },
  });
  if (!parts) return;
  try {
    const r = await sendDup('adminBankSplit', { key: x.keys[0], parts }, 'Saving…');
    toast(`${r.payNos.length} payments recorded (${r.payNos.join(', ')}). A different admin confirms each one in To do.`);
    again();
  } catch (e) { toast(e.message, 'err'); }
}
const rows = (d) => [...d.querySelectorAll('[data-bgsrow]')].map((r) => ({ bp: r.querySelector('input[id^="bs-b"]').value, amount: r.querySelector('input[id^="bs-a"]').value }));

/** 2 to 4 bank lines that are one payment: a new payment for a member, or a tie to a payment already confirmed. */
async function group(list, again) {
  const total = list.reduce((t, x) => t + Math.round(x.line.in * 100), 0);
  const got = await sheet(`${list.length} lines as one payment of ${rr(total)}`, `<div class="bglines">${list.map((x) => `<p>${line(x)}</p>`).join('')}</div>
    <p class="muted">One member paid in parts. The lines add up to ${rr(total)}.</p>
    <label class="check"><input type="radio" name="bg-how" value="new" checked><span>Record one payment for a member</span></label>
    <label for="bg-gbp">BP number</label><input id="bg-gbp" autocomplete="off" autocapitalize="characters" placeholder="e.g. BP-0042">
    <label class="check"><input type="radio" name="bg-how" value="tie"><span>Tie them to a payment already confirmed</span></label>
    <label for="bg-gno">Payment number</label><input id="bg-gno" autocomplete="off" placeholder="e.g. P-0123">`, {
    ok: 'Send',
    read: (d, err) => {
      const how = d.querySelector('input[name="bg-how"]:checked').value;
      if (how === 'new') { const bp = d.querySelector('#bg-gbp').value.trim(); if (!bp) { err('Type the BP number of the member who paid.'); return null; } return { bp }; }
      const n = d.querySelector('#bg-gno').value.replace(/\D/g, ''); if (!n) { err('Type the payment number, for example P-0123.'); return null; }
      return { payNo: `P-${n.padStart(4, '0')}` };
    },
  });
  if (!got) return;
  try {
    const r = await sendDup('adminBankGroup', { keys: list.map((x) => x.keys[0]), ...got }, 'Saving…');
    if (got.payNo) { if (!sentToSecond(r)) toast('Sent.'); } else toast(`${r.payNo} recorded for ${r.bp} (${R(r.amount)}). A different admin confirms it in To do.`);
    again();
  } catch (e) { toast(e.message, 'err'); }
}

/** The group's button: the ticked lines, in either group (one line may show a BP number and the other not). One: Record for one
 *  member (the row's own form) or Split; 2 to 4: one payment. */
async function ticked(rowOf, again) {
  const box = $('bg-out');
  const boxes = [...box.querySelectorAll('[data-bgtick]')].filter((c) => c.checked);
  const list = boxes.map((c) => rowOf(c.dataset.bgtick)).filter(Boolean);
  if (!list.length) return toast('Tick a bank line first.', 'err');
  if (list.length > MAX_GROUP) return toast(`Tick at most ${MAX_GROUP} lines for one payment.`, 'err');
  if (list.length > 1) return group(list, again);
  const x = list[0];
  const how = await sheet(`${rr(Math.round(x.line.in * 100))} · ${day(x.d)}`, `<p class="muted">${esc(x.desc || '')}</p>
    <label class="check"><input type="radio" name="bg-one" value="one" checked><span>One member paid this</span></label>
    <label class="check"><input type="radio" name="bg-one" value="split"><span>Several members: split it</span></label>`, { ok: 'Next', read: (d) => d.querySelector('input[name="bg-one"]:checked').value });
  if (how === 'split') return split(x, again);
  if (how === 'one') {
    // 2.90.0: the row is taken before the tap: Record puts a form in the button's place, so the button is not on the page after it.
    const row = boxes[0].closest('.bgrow'), rec = row.querySelector('[data-bgrec]');
    if (rec) { rec.click(); row.scrollIntoView({ block: 'center' }); }
  }
}

/** 2.71.0: each ticked line recorded for the member it shows (asked once; each a payment a different admin confirms). */
async function recordEach(rowOf, again) {
  const list = [...$('bg-out').querySelectorAll('[data-bgtick]')].filter((c) => c.checked).map((c) => rowOf(c.dataset.bgtick)).filter(Boolean);
  if (!eachHasMember(list)) return toast('Tick 2 or more lines that each show a BP number.', 'err');
  const total = list.reduce((t, x) => t + Math.round(x.line.in * 100), 0);
  if (!(await askSure(`Record ${list.length} bank lines (${rr(total)}), each for the member it shows? Each one pays what that member owes (oldest first) and the rest is paid ahead. A different admin confirms each one in To do.`, `Record ${list.length}`))) return;
  const done = [], skipped = [];
  busy(true, 'Recording…');
  try {
    for (const x of list) {
      try { const r = await run('adminRecordFromStatement', eachSend(x), false); done.push(r.payNo); } catch (e) { skipped.push({ bp: x.bp, why: e.message }); }
    }
  } finally { busy(false); }
  toast(eachWords(done, skipped), skipped.length ? 'err' : undefined);
  again();
}

/** Park an unknown payer with a note (admins only), or unpark. */
async function park(x, again) {
  const got = await sheet(`Park ${rr(Math.abs(x.amount))} · ${day(x.d)}`, `<p class="muted">${esc(x.desc || '')}</p>
    <p class="muted">For admins only. No member is chosen and no money moves. The line moves to Explained until you unpark it.</p>
    <label for="pk-n">Note: what you know</label><input id="pk-n" autocomplete="off" maxlength="160" placeholder="e.g. Same name as last month's R75">
    <label for="pk-w">Who it might be (optional)</label><input id="pk-w" autocomplete="off" maxlength="80">
    <label for="pk-a">Who you asked (optional)</label><input id="pk-a" autocomplete="off" maxlength="80" placeholder="e.g. Asked on the admins' WhatsApp">`, {
    ok: 'Park it',
    read: (d, err) => { const note = d.querySelector('#pk-n').value.trim(); if (note.length < 3) { err('Write a short note.'); return null; } return { note, who: d.querySelector('#pk-w').value.trim(), asked: d.querySelector('#pk-a').value.trim() }; },
  });
  if (!got) return;
  run('adminBankPark', { key: x.keys[0], ...got }, 'Saving…').then(() => { toast('Parked.'); again(); }, (e) => toast(e.message, 'err'));
}

/** Money out in the ledger, not in the bank: recorded twice (taken back out) or the wrong amount (to a bank line's amount). */
async function reject(x, g, again) {
  const no = otherNo(x);
  const why = await askText(`Reject ${no}: recorded twice?`, { label: `${rr(Math.abs(x.amount))} of money out has no bank line. A new entry takes it off money out; the first entry stays. A different full admin approves it. Why?`, reasons: 'otherCorrect', ok: 'Send for approval', danger: true });
  if (!why) return;
  run('adminOtherCorrect', { no, how: 'reject', st: g.id, reason: why }, 'Sending…').then((r) => { if (!sentToSecond(r)) toast('Sent.'); again(); }, (e) => toast(e.message, 'err'));
}
async function correct(x, g, again) {
  const no = otherNo(x), ls = outLines(g);
  if (!ls.length) return toast('No money-out bank line in this statement is free to match. Check the Money ledger.', 'err');
  const got = await sheet(`Correct ${no} (${rr(Math.abs(x.amount))})`, `<p class="muted">Choose the bank line that is this money. ${esc(no)} becomes its amount with a new entry for the difference; the first entry stays. A different full admin approves it.</p>
    ${ls.map((l, k) => `<label class="check"><input type="radio" name="oc-l" value="${k}"${k === 0 ? ' checked' : ''}><span><b>${rr(l.c)}</b> · ${esc(day(l.d))}${l.desc ? `<br><span class="muted">${esc(l.desc)}</span>` : ''}</span></label>`).join('')}
    <label for="oc-w">Why (kept in the log)</label><input id="oc-w" autocomplete="off" maxlength="160" value="The bank statement shows another amount">`, {
    ok: 'Send for approval',
    read: (d, err) => { const l = ls[Number(d.querySelector('input[name="oc-l"]:checked').value)], why = d.querySelector('#oc-w').value.trim(); if (why.length < 3) { err('Say why (it is kept in the log).'); return null; } return { l, why }; },
  });
  if (!got) return;
  run('adminOtherCorrect', { no, how: 'correct', key: got.l.key, amount: got.l.c / 100, st: g.id, reason: got.why }, 'Sending…').then((r) => { if (!sentToSecond(r)) toast('Sent.'); again(); }, (e) => toast(e.message, 'err'));
}

/** 2.85.0: untie a bank line from money added by hand (a super admin asks, a different full admin approves; no money moves). */
async function untie(key, again) {
  const reason = await askText('Untie from money added by hand?', { label: 'The bank line is free again and can be recorded; the money added by hand stays. A different full admin approves it. Why? (kept in the log)', reasons: 'superFix', ok: 'Send for approval' });
  if (!reason) return;
  run('adminUntieHand', { key, reason }, 'Sending…').then((r) => { if (!sentToSecond(r)) toast('Sent.'); again(); }, (e) => toast(e.message, 'err'));
}
/** Restore a payment undone by mistake (the existing restore, 2.37.0: a super admin asks, a different full admin approves). */
async function restore(no, again) {
  const reason = await askText(`Restore ${no}?`, { label: 'Its money is on this bank statement. Why was the undo a mistake? (kept in the log)', reasons: 'superFix', value: 'Undone or rejected by mistake', ok: 'Check it' });
  if (!reason) return;
  const args = { no, reason, slipShowsAll: false };
  let r; try { r = await run('adminRestorePayment', { ...args, dryRun: true }, 'Checking…'); } catch (e) { return toast(e.message, 'err'); }
  if (r.dry.proof.error) return toast(`${r.dry.proof.error} Open ${r.dry.bp} (Super admin) to restore it with the slip.`, 'err');
  if (!(await askRestore(r.dry))) return;
  run('adminRestorePayment', args, 'Sending…').then((res) => { if (!sentToSecond(res)) toast(`${no} restored`, 'ok'); again(); }, (e) => toast(e.message, 'err'));
}

/** A paid date set to the bank's date (the existing super admin fix, made at once, with the reason). */
async function paidDate(x, again) {
  const no = (x.refs || []).find((r) => /^P-\d{4,6}$/.test(r));
  const reason = await askText(`Paid date of ${no} to ${day(x.bankDay)}?`, { label: `It is ${day(x.paidOn) || 'not set'} now. The bank shows the money on ${day(x.bankDay)}. A correction entry is added to the ledger; the payment's own entry stays. Why?`, reasons: 'superFix', value: 'The bank statement shows another date or amount', ok: 'Save the paid date' });
  if (!reason) return;
  run('adminFixPaidDate', { no, paidOn: x.bankDay, reason }, 'Saving…').then(() => { toast(`${no}: paid date ${day(x.bankDay)}.`); again(); }, (e) => toast(e.message, 'err'));
}

/** Wire the fix buttons of the page (rowOf: "gid:i" => row; again: reload the page). */
export function wireFixes(r, rowOf, again) {
  const box = $('bg-out'), g = r.gap;
  const on = (sel, fn) => box.querySelectorAll(`[${sel}]`).forEach((b) => { if (b.dataset.bgwired) return; b.dataset.bgwired = '1'; b.onclick = () => fn(b); });
  on('data-bgticked', () => ticked(rowOf, again));
  on('data-bgeach', () => recordEach(rowOf, again));
  on('data-bgpark', (b) => { const x = rowOf(b.dataset.bgpark); if (x) park(x, again); });
  on('data-bgunpark', async (b) => { if (!(await askSure('Unpark this bank line? It goes back to "payer not known". The note is kept.', 'Unpark'))) return; run('adminBankUnpark', { key: b.dataset.bgunpark }, 'Saving…').then(() => { toast('Unparked.'); again(); }, (e) => toast(e.message, 'err')); });
  on('data-bgreject', (b) => { const x = rowOf(b.dataset.bgreject); if (x) reject(x, g, again); });
  on('data-bgcorrect', (b) => { const x = rowOf(b.dataset.bgcorrect); if (x) correct(x, g, again); });
  on('data-bgrestore', (b) => restore(b.dataset.bgrestore, again));
  on('data-bguntie', (b) => untie(b.dataset.bguntie, again));
  on('data-bgdate', (b) => { const x = rowOf(b.dataset.bgdate); if (x) paidDate(x, again); });
}
/** The bank line keys fold (2.90.0: on Checks on all records; bankfix.js keysHtml), super admins. */
export function wireKeys(again) {
  if ($('bg-kdry') && superAdmin()) {
    let dry = null;
    $('bg-kdry').onclick = async () => { try { dry = await run('adminBankKeys', { dry: true }, 'Counting…'); } catch (e) { return toast(e.message, 'err'); } $('bg-kout').textContent = keysWords(dry); $('bg-krun').classList.toggle('hide', !dry.add); };
    $('bg-krun').onclick = async () => {
      if (!dry || !(await askSure(`Add the key to ${dry.add} ${dry.add === 1 ? 'deposit' : 'deposits'}? Nothing about the money changes.`, 'Add the keys'))) return;
      run('adminBankKeys', {}, 'Saving…').then((x) => { toast(`${x.added} keys added. ${x.left} not on a saved statement yet.`); again(); }, (e) => toast(e.message, 'err'));
    };
  }
}

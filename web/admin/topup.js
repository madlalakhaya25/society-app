// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.83.0, Top up a payment (the server's lib/topup.js and lib/admintopup.js). The owner, 24 Dec 2026: payments confirmed for less than
// the bank line (R90 in the bank, R75 confirmed) left the difference "never accounted for". A full admin taps "Top up" on a confirmed
// payment and gives the real amount; that makes a top-up payment for the difference, waiting for a check, and a DIFFERENT full admin
// confirms it (To do > Payments, as any payment). The difference pays what the member owes now, the rest is money paid ahead; it counts
// from when it is confirmed, never earlier. Claude may suggest top-ups (marked "Suggested by Claude"); it never asks for or confirms one.
// R5 or less more on a cash or ATM deposit is the cash deposit fee, kept by the society (the owner, 24 Dec 2026): no top-up.
import { esc, fmtWhen, R } from './format.js';
import { run, toast } from './shell.js';
import { askText, askSure } from './todoitems.js';

/**
 * 2.88.2 (the owner, 25 Dec 2026: show what is already done and waiting, so nobody asks again): a payment with a top-up waiting for a
 * check has no Top up button; it says who asked and that a second admin confirms it.
 */
export const openChip = (r) => (r.openByYou ? `Done · ${r.open} asked by you, waiting for a second admin`
  : `Done · ${r.open} asked${r.openBy ? ` by ${String(r.openBy).split(/\s+/)[0]}` : ''}, waiting for a second admin`);

/** The Fix the money section: "Payments smaller than their bank line", each with Top up (and Dismiss for a suggestion by Claude). */
export async function topUpSection(box) {
  if (!box) return;
  let o;
  try { o = await run('adminTopUps', {}, false); } catch (e) { box.innerHTML = `<p class="msg err">${esc(e.message)}</p>`; return; }
  const rows = (o && o.rows) || [];
  if (!rows.length) { box.innerHTML = ''; return; }
  box.innerHTML = `<details class="acc fmrow" id="tu-fold"><summary><span class="fmt">Payments smaller than their bank line</span><small class="chip warn">${rows.length}</small></summary><div class="fmbody">
    <p class="muted">Each payment was confirmed for less than the bank line tied to it (or the slip). Top up gives the difference to the member: it pays what they owe now, the rest is money paid ahead, from when a different full admin confirms it. ${R(o.fee)} or less more on a cash deposit is the cash deposit fee, kept by the society, so it is not listed.</p>
    ${rows.map((r) => `<div class="urow"><span><b>${esc(r.no)}</b> · ${esc(r.bp)} · ${R(r.amount)} confirmed, bank line ${R(r.line)}${r.d ? ` (${esc(r.d)})` : ''}<br><span class="muted">${R(r.diff)} more${r.cash ? ' · cash deposit (R5 fee kept by the society)' : ''}</span>${r.suggest ? `<br><small class="chip info">Suggested by Claude</small> <span class="muted">${R(r.suggest.total)}${r.suggest.why ? ` · ${esc(r.suggest.why)}` : ''}</span>` : ''}${r.open ? `<br><span class="apchip wait">${esc(openChip(r))}</span>` : ''}</span>
      ${r.open ? '' : `<span><button type="button" class="btn alt sm" data-tu="${esc(r.no)}">Put the amount right</button>${r.suggest ? `<button type="button" class="btn alt sm" data-tudrop="${esc(r.no)}">Dismiss</button>` : ''}</span>`}</div>`).join('')}</div></details>`;
  box.querySelectorAll('[data-tu]').forEach((b) => { b.onclick = () => topUpAsk(b.dataset.tu, () => topUpSection(box)); });
  box.querySelectorAll('[data-tudrop]').forEach((b) => { b.onclick = () => dismiss(b.dataset.tudrop, () => topUpSection(box)); });
}

async function dismiss(no, after) {
  const why = await askText(`Dismiss Claude's top-up suggestion for ${no}?`, { label: 'Why (the log keeps it)', ok: 'Dismiss' });
  if (!why) return;
  try { await run('adminTopUpDismiss', { no, why }); toast('Dismissed.'); after(); } catch (e) { toast(e.message, 'err'); }
}

/**
 * "Top up this payment": reads the payment's facts, asks the real amount (the bank line's, or a free line of the member, or the slip's
 * with a reason), then asks the server. A possible double (credit added by hand that day, or a payment that looks the same) is shown,
 * and sent again only when the admin says it is not the same money.
 */
export async function topUpAsk(no, after = () => {}, f0 = null) {
  let f = f0; // 2.93.0: amountright.js has read the facts already (one read on a phone)
  if (!f) try { f = await run('adminTopUps', { no }); } catch (e) { toast(e.message, 'err'); return; }
  const p = f.pay;
  if (p.status !== 'confirmed' || p.topUpOf) { toast(p.topUpOf ? `${no} is a top-up. Top up ${p.topUpOf} instead.` : 'Only a confirmed payment can be topped up.', 'err'); return; }
  if (f.open) { toast(`${f.open}, a top-up of ${no}, is already asked${f.openBy ? ` by ${f.openBy}` : ''}: waiting for a second admin to confirm or reject it.`, 'err'); return; }
  let total = 0, key = '', why = '';
  // 2.84.1: a bank record that is no saved bank line (an old key, a deposit with no line): no top-up from a line, a chosen line or a slip.
  if (!f.line && f.preview && f.preview.stop) { toast(f.preview.stop, 'err'); return; }
  if (f.line) {
    total = f.line.total;
    const pv = f.preview || {};
    if (pv.stop) { toast(pv.stop, 'err'); return; }
    const sug = f.suggest ? ` Suggested by Claude${f.suggest.why ? `: ${f.suggest.why}` : ''}.` : '';
    const fee = pv.fee ? `, less the cash deposit fee (${R(pv.fee)}, kept by the society)` : '';
    if (!await askSure(`Top up ${no} by ${R(pv.diff)}? Its bank line${f.line.d ? ` (${f.line.d})` : ''} shows ${R(total)}; ${no} counts ${R(p.now)}${fee}.${sug} A different full admin confirms it.`, 'Ask for the top-up')) return;
  } else {
    const c = f.candidates || [];
    const pick = c.length ? await askText(`${no} has no bank line tied. Type the number of a bank line of ${p.bp}, or 0 to use the slip.`, { label: c.map((x, i) => `${i + 1}: ${x.d} ${R(x.amount)} ${x.desc || ''}`).join(' · '), value: '1', ok: 'Next' }) : '0';
    if (pick == null) return;
    const n = Number(pick);
    if (n >= 1 && n <= c.length) { key = c[n - 1].key; total = c[n - 1].amount; }
    else {
      // The review of #326: only an amount read on the slip (by the phone, or by Claude when it was sure); otherwise tie the line first.
      const read = (p.slips || []).filter((v) => v > p.now);
      if (!p.slip || !read.length) { toast(`No read of the slip of ${no} shows more than ${R(p.now)}. Tie its bank line first (Money > Bank and fixes), then top up from the line.`, 'err'); return; }
      const t = read.length === 1 ? String(read[0]) : await askText(`Which amount on the slip of ${no}? (it counts ${R(p.now)})`, { label: `Read on the slip: ${read.map(R).join(' or ')}`, value: String(read[0]), ok: 'Next' });
      if (t == null) return;
      total = Number(String(t).replace(/[^\d.]/g, ''));
      why = await askText('Why (at least 10 letters, with the amount on the slip)', { label: `For example: The slip shows ${R(total)}`, value: `The slip shows ${R(total)}`, ok: 'Next' });
      if (!why) return;
    }
  }
  const send = async (extra = {}) => run('adminTopUp', { no, total, key, why, ...extra });
  let r;
  try { r = await send(); } catch (e) {
    const m = String(e.message || '');
    if (!/^Possible (double|duplicate):/.test(m)) { toast(m, 'err'); return; }
    if (!await askSure(`${m} Ask for the top-up anyway?`, 'It is not the same money')) return;
    try { r = await send(/^Possible double:/.test(m) ? { handOk: true } : { allowDup: true }); } catch (e2) {
      const m2 = String(e2.message || '');
      if (!/^Possible duplicate:/.test(m2) || !await askSure(`${m2} Ask for the top-up anyway?`, 'It is not the same money')) { if (!/^Possible duplicate:/.test(m2)) toast(m2, 'err'); return; }
      try { r = await send({ handOk: true, allowDup: true }); } catch (e3) { toast(e3.message, 'err'); return; }
    }
  }
  toast(`${r.payNo}: a top-up of ${R(r.diff)} for ${no}. A different full admin confirms it in To do.`);
  after(r);
}

/** The line under a payment on the member's admin page: what it is a top-up of, or the top-ups it has. */
export const topUpNote = (p) => (p.topUpOf ? `Top-up of ${p.topUpOf}${p.topUp && p.topUp.at ? ` · asked by ${p.topUp.by || 'an admin'} ${fmtWhen(p.topUp.at)}` : ''}${p.topUp && p.topUp.suggestedBy ? ` · suggested by ${p.topUp.suggestedBy}` : ''}`
  : (p.topUps || []).length ? `Topped up by ${p.topUps.join(', ')}` : '');

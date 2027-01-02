// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// "Record a payment", amount first: one form for the Money tab quick screen, the member page, the bank statement and
// unlinked deposits. Who → how much (quick buttons) → where the money goes (plan.js, the server's rule) → how → proof →
// date → save. The server says what is owed (adminOwed) and works the split out again when it saves and confirms.
import { esc, R, fmtDate as fmtDay } from './format.js';
import { loadingState, showFail } from './ui.js';
import { planFor, defaultItems, planLines, quickAmounts, cashPaid, ROUND } from './plan.js';
import { keepsRound } from './money.js'; // 2.103.0: R5 over on a transfer is the member's own

let seq = 0;
// Each line of where the money goes gets a drawn icon (theme.css .il): paid, part paid, not paid, kept ahead, to the fund.
const MARK = { ok: 'yes', part: 'wait', no: 'no', ahead: 'ahead', fund: 'fund' };
const itemName = (it) => (it === 'REG' ? 'Joining fee' : 'Contribution ' + it);

/** The plan lines as a list (the confirm card uses the same). p: the payment's method and bank line, for the cash deposit fee. */
export function planHtml(plan, levy, closedIds, p = null) {
  const lines = planLines(plan, levy, closedIds, cashPaid(p));
  return lines.length ? `<ul class="plan il">${lines.map((l) => `<li class="pl-${l.kind} ${MARK[l.kind]}">${esc(l.text)}</li>`).join('')}</ul>` : '';
}

/**
 * 2.83.0, a top-up on the confirm card (the review of #326): what it tops up, the real amount and how it is known, the first payment's
 * slip and what was read on it, the cash deposit fee taken off, and, highlighted, credit added by hand that day for the same difference
 * (the server asks the confirming admin to say it is not the same money).
 */
export function topUpCardHtml(x) {
  const t = x && x.topUpOf ? x.topUp || {} : null;
  if (!t) return '';
  const how = t.basis === 'slip' ? 'its slip' : t.basis === 'chosen' ? 'the bank line chosen for it' : 'its bank line';
  const read = (t.slips || []).length ? ` Read on the slip of ${esc(x.topUpOf)}: ${t.slips.map((v) => esc(R(v))).join(' or ')}.` : '';
  return `<p class="msg info">Top-up of <b>${esc(x.topUpOf)}</b>: ${esc(how)} shows ${esc(R(t.total))}; ${esc(x.topUpOf)} counted ${esc(R(t.was))}${t.fee ? `, less the cash deposit fee (${esc(R(t.fee))}, kept by the society)` : ''}.${read}${t.ofFile ? ` <button class="lnk" type="button" data-file="${esc(t.ofFile)}">View the slip of ${esc(x.topUpOf)}</button>` : ''}${t.suggestedBy ? ` Suggested by ${esc(t.suggestedBy)}.` : ''}</p>`
    + (t.hand ? `<p class="msg warn stop">Possible double: ${esc(t.hand)} Confirm only if it is not the same money.</p>` : '')
    // 2.84.0: Claude proposed it; the admin who confirms opens the bank line (and the slip) here first: the server keeps that they did.
    + (t.proposal ? `<p class="msg info">Claude proposed this top-up (${esc(t.proposal)}). Before you confirm it, open the bank line${t.needSlip ? ' and the slip' : ''}.
      <button class="btn alt" type="button" data-qtopen="${esc(t.proposal)}" data-what="line">Open the bank line</button>${t.needSlip ? ` <button class="btn alt" type="button" data-qtopen="${esc(t.proposal)}" data-what="slip">Open the slip</button>` : ''}</p>` : '');
}

/** Who recorded a payment and from what, for the confirm card. */
export function sourceText(x) {
  if (!x.recordedBy) return 'Sent by the member';
  const who = x.recordedByName || 'an admin';
  return ({ statement: `Recorded by ${who} from the bank statement`, deposit: `Recorded by ${who} from an unlinked bank deposit`,
    proof: `Recorded by ${who} from the member's proof. Check the bank.`, cash: `Recorded by ${who}: cash given to them`,
    topup: `Top-up of ${x.topUpOf || 'a confirmed payment'}, asked by ${who}: the difference to the bank line or slip. Check it against ${x.topUpOf || 'that payment'}'s bank line.` })[x.source] || `Recorded by ${who}`;
}

/** 2.102.0: the server's words when a bank line may be a payment the member sent that still waits (adminpay.js preparePayment). */
export const WAITS = /already has (P-\d{4,6}) .*waiting for a check\. This bank line may be that payment/;
/**
 * Put the record form in box.
 *   bp: the member (or askBp: true for a deposit: type the BP number first)
 *   fixed: { amount, date } when the bank says how much and when (statement, deposit): no amount box, how or proof
 *   shared: a file shared from WhatsApp, used as the proof
 *   prefill: { amount, date, seen, amounts, dates } read from the proof (seen: what was read, shown above the amount;
 *            amounts and dates: everything read, to warn when what is typed is not on the slip)
 *   save(data): calls the server with { bp, items, amount, paidOn, method, file, allowDup } and returns { payNo }
 *   done(r): after saving
 *   isPay(no) (2.102.0, a bank line): the member sent this money already and it waits for a check as payment no: "It is P-0105" calls it
 *            instead of recording the line again
 *   deps: { run, toast, askSure, fileForUpload }
 */
export async function recordForm(box, { bp, askBp, fixed, shared, prefill, save, done, saveLabel, isPay }, deps) {
  const id = `rf${++seq}-`, q = (k) => box.querySelector(`#${id}${k}`);
  let info = null, chosen = null, sharedFile = shared || null;

  const shell = () => {
    box.innerHTML = `<div class="rec">
      ${askBp ? `<label for="${id}bp">BP number</label><div class="row"><input id="${id}bp" inputmode="numeric" placeholder="e.g. 0123" autocomplete="off"><button class="mini alt" type="button" id="${id}find">Show</button></div>` : ''}
      <div id="${id}body">${bp ? loadingState('Loading what they owe…') : ''}</div></div>`;
    if (askBp) {
      const go = () => { const v = q('bp').value.trim(); if (v) load(v); };
      q('find').onclick = go;
      q('bp').onkeydown = (e) => { if (e.key === 'Enter') go(); };
    }
  };

  const load = async (who) => {
    const again = () => load(who); // the read of what they owe, never the save
    q('body').innerHTML = loadingState('Loading what they owe…');
    try { info = await deps.run('adminOwed', { bp: who }, false); } catch (e) { showFail(q('body'), e, { again }); return; }
    chosen = null;
    body();
  };

  const owedText = () => {
    const tot = info.owed.reduce((t, o) => t + o.amount, 0);
    const list = info.owed.map((o) => `<span class="nw">${esc(o.no === 'REG' ? 'joining fee' : o.no)} ${R(o.amount)}</span>${o.part - (o.sent || 0) > 0.004 ? ` (${R(o.part - (o.sent || 0))} already paid)` : ''}${o.sent ? ` (${R(o.sent)} sent, waiting for a check)` : ''}`).join(' · ');
    const wait = info.waiting.length ? `<br><span class="muted">Waiting for a check: ${info.waiting.map((w) => `${esc(w.no)} ${R(w.amount)}`).join(', ')}</span>` : '';
    return `<p class="rec-owe"><b>${esc(info.bp)} · ${esc(info.name)}</b><br>${tot ? `Owes <b>${R(tot)}</b>: ${list}` : 'Owes nothing right now.'}${info.credit ? ` · Credit ${R(info.credit)}` : ''}${wait}</p>`;
  };

  const body = () => {
    const quick = fixed ? [] : quickAmounts(info);
    const pre = prefill || {};
    const start = fixed ? fixed.amount : pre.amount || (quick[0] ? quick[0].amount : '');
    q('body').innerHTML = `${owedText()}
      ${pre.seen && !fixed ? `<p class="msg ok rec-seen">Read from the slip: ${esc(pre.seen)}. Check it against the picture.</p>` : ''}
      ${fixed ? `<p class="rec-amt">Amount: <b>${R(fixed.amount)}</b> · ${esc(fmtDay(fixed.date))}</p>` : `<label for="${id}a">How much did they pay? (R)</label>
      ${quick.length ? `<div class="qbtns">${quick.map((b, k) => `<button class="mini alt" type="button" data-q="${k}">${esc(b.label)}</button>`).join('')}</div>` : ''}
      <input id="${id}a" inputmode="decimal" value="${esc(start)}">`}
      <div id="${id}plan" aria-live="polite"></div>
      ${info.owed.length || info.advanceRoom ? `<button class="link inl" type="button" id="${id}ch" aria-expanded="false">Change what it's for</button><div id="${id}for" hidden></div>` : ''}
      ${fixed ? '' : `<label for="${id}m">How did they pay?</label><select id="${id}m"><option value="EFT">EFT (bank transfer)</option><option value="Cash deposit">Cash deposit at the bank</option><option value="Cash to an admin">Cash given to me</option></select>
      ${sharedFile ? `<p class="msg ok" id="${id}sh">The proof is attached (${esc(sharedFile.name)}). <button class="link inl" type="button" id="${id}shx">Use a different file</button></p>` : ''}
      <div id="${id}pf" ${sharedFile ? 'hidden' : ''}><label for="${id}f">Proof of payment they sent</label><input id="${id}f" type="file" accept="image/*,application/pdf"></div>
      <label for="${id}d">Date paid</label><input id="${id}d" type="date" value="${esc(pre.date || new Date().toISOString().slice(0, 10))}">
      <label for="${id}br">Name on the bank statement (only if it is not the member's)</label><input id="${id}br" maxlength="40" autocomplete="off" placeholder="e.g. X Zikizela, or a relative's name">`}
      <p class="muted">A different admin confirms it.</p>
      <button class="btn" type="button" id="${id}go">${esc(saveLabel || 'Save')}</button>`;
    box.querySelectorAll('[data-q]').forEach((b) => { b.onclick = () => { q('a').value = quick[Number(b.dataset.q)].amount; show(); }; });
    if (q('a')) q('a').oninput = show;
    if (q('d')) q('d').onchange = show;
    if (q('ch')) q('ch').onclick = () => { const open = q('for').hidden; q('for').hidden = !open; q('ch').setAttribute('aria-expanded', String(open)); if (open) forBox(); else { chosen = null; show(); } };
    if (q('m')) q('m').onchange = () => { if (!sharedFile) q('pf').hidden = q('m').value === 'Cash to an admin'; show(); };
    if (q('shx')) q('shx').onclick = () => { sharedFile = null; q('sh').remove(); q('pf').hidden = false; };
    q('go').onclick = go;
    show();
  };

  const amount = () => Number(fixed ? fixed.amount : q('a').value);
  const items = () => chosen || defaultItems(info.owed, amount(), info.levy);
  const soc = () => ({ regFee: info.regFee, levy: info.levy });

  /** "Change what it's for": tick the owed items, and how many contributions ahead. Untouched, it is everything owed. */
  const forBox = () => {
    const now = items(), adv = now.find((x) => /^ADV\d$/.test(x));
    q('for').innerHTML = `${info.owed.map((o) => `<label class="check"><input type="checkbox" data-n="${esc(o.no)}" ${now.includes(o.no) ? 'checked' : ''}><span><b>${R(o.amount)}</b> · ${esc(itemName(o.no))}</span></label>`).join('')}
      ${info.advanceRoom ? `<label for="${id}adv">Contributions ahead</label><select id="${id}adv">${[...Array(Math.min(6, info.advanceRoom) + 1).keys()].map((n) => `<option value="${n}" ${adv === 'ADV' + n ? 'selected' : ''}>${n ? `${n} × ${R(info.levy)}` : 'None'}</option>`).join('')}</select>` : ''}`;
    q('for').onchange = () => {
      const ticks = [...q('for').querySelectorAll('input:checked')].map((x) => x.dataset.n), n = q('adv') ? Number(q('adv').value) : 0;
      chosen = ticks.concat(n ? ['ADV' + n] : []);
      show();
    };
  };

  /** What is typed but not on the slip (amount, date): warned here and asked again on Save. Nothing read: no warning. */
  const day = (d) => fmtDay(d);
  const slipDiff = () => {
    const pre = prefill || {}, out = [];
    if (fixed) return out;
    const amts = (pre.amounts || (pre.amount ? [pre.amount] : [])).map(Number).filter((v) => v > 0), a = amount();
    if (amts.length && a > 0 && !amts.some((v) => Math.abs(v - a) < 0.01)) out.push(`The slip shows ${amts.map(R).join(' or ')}. You typed ${R(a)}.`);
    const dates = pre.dates || (pre.date ? [pre.date] : []), d = q('d') ? q('d').value : '';
    if (dates.length && d && !dates.includes(d)) out.push(`The slip shows ${dates.map(day).join(' or ')}. The date paid is ${day(d)}.`);
    return out;
  };
  /** Where the money goes, worked out as the server will. */
  const show = () => {
    const a = amount(), out = q('plan');
    const diff = slipDiff().map((t) => `<p class="msg warn">${esc(t)}</p>`).join('');
    if (!(a > 0)) { out.innerHTML = diff; return; }
    const its = items();
    if (!its.length) { out.innerHTML = '<p class="msg err">Choose what it is for.</p>'; return; }
    const how = fixed ? { from: fixed.line } : { method: q('m').value }, plan = planFor(a, its, info.owed, soc(), { keepRound: keepsRound(how) });
    const over = plan.credit > info.room + ROUND;
    out.innerHTML = `${diff}${planHtml(plan, info.levy, [], how)}${over ? `<p class="muted">More than the usual limit: ${esc(info.bp)} can hold ${R(info.room)} more within 6 contributions ahead. The money is already paid, so the extra ${R(plan.credit - info.room)} is kept as their credit too.</p>` : ''}`;
  };

  async function go() {
    const a = amount();
    if (!(a > 0)) return deps.toast('Type the amount they paid.', 'hint');
    // 2.126.0: everything is read now, before the picture is made ready: another member could be shown by then, and the payment saved for them.
    const was = info, diff = slipDiff(), data = { bp: info.bp, items: chosen || [], amount: a, paidOn: fixed ? fixed.date : q('d').value, ...(q('br') && q('br').value.trim() ? { bankRef: q('br').value.trim() } : {}) };
    let file = null;
    if (!fixed) {
      data.method = q('m').value;
      const method = data.method, f = (q('f') && q('f').files[0]) || sharedFile;
      if (method !== 'Cash to an admin' && !f) return deps.toast('Add the proof of payment the member sent you.', 'hint');
      try { file = f ? await deps.fileForUpload(f) : null; } catch (e) { return deps.toast(e); }
    }
    data.file = file;
    if (diff.length && !(await deps.askSure(`${diff.join(' ')} Save anyway?`, 'Save anyway'))) return;
    const btn = q('go');
    if (info !== was || !btn) return deps.toast(`Not saved: another member was opened while the payment of ${was.bp} was being made ready.`, 'problem'); btn.disabled = true;
    const send = (allowDup) => save({ ...data, allowDup }).then((r) => {
      box.innerHTML = `<p class="msg ok"><b>${esc(r.payNo)}</b> saved for ${esc(info.bp)}. Another admin (not you) confirms it.</p>${r.held ? `<p class="msg warn stop">Held: it may be the same money as ${esc(r.held.join(', '))}. It can be confirmed once an admin decides on the Doubles page.</p>` : ''}`;
      if (done) done(r, { ...data, name: info.name });
    }, async (e) => {
      const waits = isPay && !allowDup && (e.message.match(WAITS) || [])[1];
      if (waits && await deps.askSure(`${e.message.replace(/^Possible duplicate: /, '')} Is it ${waits}? Then nothing is recorded: ${waits} is confirmed in To do, and this line is tied to it after that.`, `Yes, it is ${waits}`)) {
        return isPay(waits).then(() => { box.innerHTML = `<p class="msg ok">Nothing was recorded: this bank line is <b>${esc(waits)}</b>. Another admin confirms ${esc(waits)} in To do.</p>`; if (done) done({ payNo: waits, isPay: true }, { ...data, name: info.name }); }, (x) => { btn.disabled = false; deps.toast(x); });
      }
      if (/^Possible duplicate/.test(e.message) && !allowDup && await deps.askSure(e.message.replace(/^Possible duplicate: /, '') + ' Save it anyway? It is held until an admin decides on the Doubles page.', 'Save anyway')) return send(true);
      btn.disabled = false; deps.toast(e);
    });
    return send(false);
  }

  shell();
  if (bp) await load(bp);
}

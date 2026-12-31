// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.126.0 (the owner's choice from drawings, 31 December 2026): Payments to Check is a sorted list. What decides it, without a page, so the
// unit tests check it (tests/unit/paycheck.test.mjs): which part of the list a payment is in (groupOf), the short reason on its row, what
// the slip says beside what the app says (compareSlip), and which payment is before and after another (keepOrder, nextAfter).
// It only sorts and words what is known already: it never confirms, and nothing here says that a payment is right. "Slip and App Agree"
// needs a slip that was read, with the same amount and the same date; a slip nobody read is said to be not read.
import { compare, slipNote } from './slipfacts.js';
import { cardBlock, amountStop } from './claim.js';
import { fmtDay, fmtWhen, rand } from './fmt.js';

/** The parts of the list, in the order they are shown: [key, heading, sign, tone]. Every waiting payment is in one of them, once. */
export const GROUPS = Object.freeze([['look', 'Look Carefully', 'warn', 'bad'], ['unread', 'Slip Not Read Yet', 'receipt', 'mut'], ['agree', 'Slip and App Agree', 'check', 'good'],
  ['bank', 'Seen in the Bank', 'bank', 'good'], ['other', 'For a Different Admin', 'users', 'info']]);

const noWeekday = (t) => String(t || '').replace(/^\D+?, /, '');
/** "25 Nov" and "25 Nov, 11:12". */
export const dayShort = (v) => noWeekday(fmtDay(v));
export const whenShort = (v) => noWeekday(fmtWhen(v));

const usable = (r) => (r && !r.error && Array.isArray(r.amounts) ? { refs: [], dates: [], ...r } : null);
/** What a phone read from the slip (now, or kept on the payment), or null. */
export const phoneRead = (x) => usable(x.read) || usable(x.proofRead);
/** Claude's own reading, or null. sure: high or medium, as claim.js amountStop asks. */
const robot = (x) => (x.robotRead ? { ...x.robotRead, sure: ['high', 'medium'].includes(x.robotRead.confidence) } : null);
const bpIn = (s) => { const m = /\bBP[\s-]*0*(\d{1,6})\b/i.exec(String(s || '')); return m ? 'BP-' + m[1].padStart(4, '0') : ''; };
const same = (a, b) => Math.abs(Number(a) - Number(b)) < 0.01;
/**
 * The slip beside the app: [{ key, label, app, slip, state }], state 'same', 'differs' or 'none' (not found on the slip). Amount and Date
 * always; BP Number only when the slip names a different one. When a phone and Claude read it differently, the one that differs is shown:
 * the page never looks better than what is known. Null when nothing has read the slip.
 */
export function compareSlip(x) {
  const f = phoneRead(x), rr = robot(x);
  if (!f && !rr) return null;
  const c = f ? compare(f, x) : { amount: 'none', ref: 'none', date: 'none' };
  const day = String(x.paidOn || '').slice(0, 10), amounts = f ? f.amounts.map(Number).filter((v) => v > 0) : [];
  const line = (key, label, app, reads) => {
    const r = reads.find((v) => v.state === 'differs') || reads.find((v) => v.state === 'same');
    return { key, label, app, slip: r ? r.slip : '', state: r ? r.state : 'none' };
  };
  const phoneState = (s) => (s === 'ok' ? 'same' : s);
  const rows = [
    line('amount', 'Amount', rand(x.amount), [{ state: phoneState(c.amount), slip: c.amount === 'ok' ? rand(x.amount) : amounts.slice(0, 2).map(rand).join(' or ') },
      ...(rr && rr.amount != null ? [{ state: same(rr.amount, x.amount) ? 'same' : 'differs', slip: rand(rr.amount) }] : [])]),
    line('date', 'Date', dayShort(x.paidOn) || 'No date', [{ state: phoneState(c.date), slip: c.date === 'ok' ? dayShort(x.paidOn) : dayShort((f && f.dates[0]) || '') },
      ...(rr && rr.date && day ? [{ state: rr.date === day ? 'same' : 'differs', slip: dayShort(rr.date) }] : [])]),
  ];
  const got = rr ? bpIn(rr.reference) : '', bp = String(x.bp || '').toUpperCase();
  const ref = line('ref', 'BP Number', bp, [{ state: phoneState(c.ref), slip: c.ref === 'ok' ? bp : (f && f.refs[0]) || '' }, ...(got ? [{ state: got === bp ? 'same' : 'differs', slip: got }] : [])]);
  return ref.state === 'differs' ? [...rows, ref] : rows;
}

/** The first part of the notes the server kept ("Amount is more than owed; paid late"), short enough for a row; the payment shows all of them. */
function firstNote(checks) {
  const t = String(checks || '').split(/;|\. /)[0].trim().replace(/\.$/, '');
  if (t.length <= 60) return t;
  const cut = t.slice(0, 60); return `${cut.slice(0, cut.lastIndexOf(' ') > 20 ? cut.lastIndexOf(' ') : 60)}…`;
}
/** Two different payments' numbers in words: "P-0449", "P-0449 and P-0451". */
const and = (list) => (list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}` : list[0] || '');

/**
 * Everything about this payment an admin must look at, in a few words each, the most important first; [] when there is nothing. What the page
 * knows and this file cannot is in ctx: held (the numbers of the pairs on Possible Doubles that hold it back, or null), kindAsk (cash
 * deposit or EFT is asked), nobody (no admin may confirm it now), warns (how many warnings its history has; undefined: not read yet).
 */
export function lookAt(x, ctx = {}) {
  const out = [], cmp = compareSlip(x) || [], row = (k) => cmp.find((r) => r.key === k) || {}, f = phoneRead(x), rr = robot(x);
  if (row('amount').state === 'differs') out.push(`slip says ${row('amount').slip}`);
  else if (amountStop(x) || (f && slipNote(f, x))) out.push('the slip shows another amount');
  if (row('ref').state === 'differs') out.push(`slip is for ${row('ref').slip}`);
  if ((ctx.held || []).length) out.push(`held, may be a double of ${and(ctx.held)}`);
  else if ((x.doubles || []).length) out.push(`may be a double of ${and(x.doubles.map((d) => d.no))}`);
  if (x.topUp && x.topUp.hand) out.push('may be a double of credit added by hand');
  if (x.topUp && x.topUp.proposal) out.push('open its bank line first');
  if (row('date').state === 'differs') out.push(`slip says ${row('date').slip}`);
  if (x.payerCheck && x.payerCheck.warn) out.push('check who paid');
  if (x.checks) out.push(firstNote(x.checks));
  if (ctx.kindAsk) out.push('cash deposit or EFT?');
  if (x.seenOnStatement && x.seenOnStatement.robot && !(x.seenOnStatement.ok && x.seenOnStatement.ok.by)) out.push('nobody checked Claude\'s bank match');
  if (ctx.warns > 0) out.push(`${ctx.warns} ${ctx.warns === 1 ? 'warning' : 'warnings'} in its history`);
  if (ctx.nobody) out.push('no admin may confirm it now');
  if (x.read && x.read.error && !f && !rr) out.push('slip could not be read');
  else if (cmp.length) {
    if (row('amount').state === 'none') out.push('no amount found on the slip');
    if (row('date').state === 'none') out.push('no date found on the slip');
    const c = f ? compare(f, x) : {};
    if (rr && !rr.sure && (c.amount !== 'ok' || c.date !== 'ok') && row('amount').state === 'same' && row('date').state === 'same') out.push('slip is hard to read'); // only an unsure reading says it is the same
  }
  return out;
}
const upper = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const hasSlip = (x) => !!(x.file || x.driveUrl);

/** Why this admin waits for a different one, in a few words (claim.js cardBlock says it in full on the payment). */
export function ownWhy(email, x) {
  const me = String(email || '').toLowerCase(), is = (e) => !!e && String(e).toLowerCase() === me;
  if (is(x.recordedBy)) return 'You recorded it';
  if (x.proofAddedVia && is(x.proofAddedByEmail)) return 'You added the proof';
  if (is((x.reopened || {}).byEmail)) return 'You sent it back';
  if (is((x.amountFixedBy || {}).byEmail)) return 'You changed the amount';
  if (is((x.payLinkBy || {}).byEmail)) return 'You made its pay link';
  return 'You had a part in it';
}
/**
 * The part of the list a payment is in, and the words on its row: { key, why }. ctx: as lookAt, and email, alone (state.js aloneNow) and
 * checking (another admin has it open: its row says who, beside these words). The first that fits: anything to look at; one this admin may not confirm; one a person saw on the bank statement; no slip; a slip read
 * with the same amount and date; else the slip was not read yet.
 */
export function groupOf(x, ctx = {}) {
  const look = lookAt(x, ctx), sent = x.receivedAt ? `${x.recordedBy ? 'Recorded' : 'Sent'} ${dayShort(x.receivedAt)}` : `Paid ${dayShort(x.paidOn)}`;
  if (look.length || ctx.checking) return { key: 'look', why: upper(look.slice(0, 2).join(', ')) };
  if (cardBlock(ctx.email, x, !!ctx.alone)) return { key: 'other', why: ownWhy(ctx.email, x) };
  if (x.seenOnStatement) return { key: 'bank', why: `Paid ${dayShort(x.paidOn)}${hasSlip(x) ? '' : ', no slip'}` };
  if (!hasSlip(x)) return { key: 'look', why: 'No slip' };
  if ((compareSlip(x) || []).length) return { key: 'agree', why: sent }; // lookAt found no difference, and an amount and a date
  return { key: 'unread', why: x.robotAsk ? `${sent}, Claude was asked to read it` : sent };
}
/** The whole list in its parts: [{ key, label, sign, tone, rows: [{ x, i, why }] }], only the parts with something in them. of(x): its ctx. */
export function sortPays(list, of = () => ({})) {
  const all = (list || []).map((x, i) => ({ x, i, ...groupOf(x, of(x)) }));
  return GROUPS.map(([key, label, sign, tone]) => ({ key, label, sign, tone, rows: all.filter((r) => r.key === key) })).filter((g) => g.rows.length);
}

/**
 * The order the arrows and the next payment follow: the order last shown (kept) for those still waiting, then the new ones as the list has
 * them. So the next one is never another than the admin expects, while others confirm payments.
 */
export function keepOrder(kept, now) { const still = (kept || []).filter((n) => now.includes(n)); return [...still, ...now.filter((n) => !still.includes(n))]; }
/** The payment that opens after no was decided: the next one waiting in the order it stood in, else the first; '' when none is left. skip: those that wait for a different admin. */
export function nextAfter(order, no, skip = () => false) {
  const at = order.indexOf(no), left = [...order.slice(at + 1), ...order.slice(0, Math.max(0, at))].filter((n) => n !== no && !skip(n));
  return left[0] || '';
}
/**
 * The list was read again but the page was not drawn again (somebody is typing on it): its buttons go by place, so every payment keeps its
 * place, one that is gone keeps an old copy there (gone: true; the server refuses it), and new ones come at the end.
 */
export function samePlaces(was, now) {
  const by = new Map((now || []).map((x) => [x.no, x])), out = (was || []).map((x) => { const n = by.get(x.no); by.delete(x.no); return n || { ...x, gone: true }; });
  return [...out, ...by.values()];
}

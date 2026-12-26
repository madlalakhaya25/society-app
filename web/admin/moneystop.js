// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.97.0, Families to pay: the two clear stops on a payment that waits (payouts.js), drawn instead of a plain warning box: not enough
// of the money is seen in the bank yet, and the bank account changed. Looks only: every amount is the server's own answer
// (adminPayoutBanked) and nothing here decides what may be paid. Plain functions, no page access, so the unit tests check them.
import { esc, R } from './format.js';
import { icon, clearStop } from './ui.js';
import { holdLineHtml } from './holdline.js';
import { last4 } from './parts.js';

const pct = (n, of) => (of > 0 ? Math.round(Math.min(Math.max(n / of, 0), 1) * 1000) / 10 : 0);
/**
 * The bar of the money seen in the bank. b: the server's figures { banked, collected, notSeen, paidSoFar, waiting, most }.
 * The whole bar is what was collected; seen is the part of it seen in the bank, mark is where this payment ends (with what the family
 * was already paid), never outside the bar. total: what the family will have been paid in all.
 */
export function seenBar(b) {
  const total = Number(b.paidSoFar || 0) + Number(b.waiting || 0), of = Math.max(Number(b.collected || 0), Number(b.banked || 0)), seen = pct(Number(b.banked || 0), of);
  return { seen, rest: Math.round((100 - seen) * 10) / 10, mark: Math.min(Math.max(pct(total, of), 1), 99), total };
}

/** Amber: do not pay this yet. more: markup under the panel (what to do, the payments not seen, asking a second admin). */
export function seenStop(b, more) {
  const x = seenBar(b), part = Number(b.paidSoFar || 0) > 0, most = Number(b.most || 0);
  const mark = part ? `With this payment, ${R(x.total)}` : `This payment, ${R(x.total)}`;
  const label = `${R(b.banked)} seen in the bank of ${R(b.collected)} collected. ${part ? `With this payment the family has ${R(x.total)} in all` : `This payment is ${R(x.total)}`}.`;
  const row = (kind, name, text) => ({ kind, name, text });
  const panel = holdLineHtml({ mark: x.mark, ticks: [], parts: [{ kind: 'back', pct: x.seen }, { kind: 'gap', pct: x.rest }].filter((p) => p.pct > 0) },
    { label, death: mark, tick: String, rows: [row('back', 'Seen in the bank', R(b.banked)), row('gap', 'Still to be seen', R(b.notSeen || 0)), row('none', 'Most for now (fill in again first)', most > 0 ? R(most) : 'nothing yet')] }, esc);
  return clearStop('warn', 'Do not pay this yet', `<p>Not enough of the money is seen in the bank.</p>${panel}${more}`, { icon: 'clock', cls: 'hsum ppbank' });
}

const dots = (s) => (s ? `•••• ${s}` : 'not known');
/** The old account and the new one side by side, only the last 4 digits. old: { name ('It was', 'On file, part 1'), last4 }. */
export function acctPair(old, now) {
  const say = `${old.name}${old.name === 'It was' ? '' : ':'} ${old.last4 ? `an account ending ${old.last4}` : 'not known'}. Now ${now ? `an account ending ${now}` : 'not known'}.`;
  return `<div class="hline acpair" role="img" aria-label="${esc(say)}"><span><small>${esc(old.name)}</small><b${old.name === 'It was' ? ' class="gone"' : ''}>${esc(dots(old.last4))}</b></span>${icon('arrow')}<span><small>Now</small><b>${esc(dots(now))}</b></span></div>`;
}
/**
 * Red: the bank account changed (p.accountWas, typed differently the time before) or it is not the account on file (p.accountChange,
 * rule 8, which also locks approval until a phone call is recorded). onFile: parts.accountOnFile(x). cell: the claimant's number, for
 * the phone button; '' for no button. say: who phones, in place of "Phone the family before you approve." extra: markup (the recorded call and the call form). '' when neither is so.
 */
export function accountStop(p, { onFile, cell = '', say = 'Phone the family before you approve.', extra = '' } = {}) {
  if (!p || (!p.accountWas && !p.accountChange)) return '';
  const now = last4(p.account), was = p.accountWas ? last4(p.accountWas) : '', file = p.accountChange && onFile ? onFile.last4 : '';
  const pairs = [p.accountWas ? { name: 'It was', last4: was } : null, file && file !== was ? { name: `On file, ${onFile.from === 'letter' ? 'bank\u00a0letter' : 'part\u00a01'}`, last4: file } : null].filter(Boolean);
  const called = !!(p.callCheck && p.callCheck.answer === 'confirmed');
  // The server's sentence names the account on file; not said again when the pair above already shows it (two different endings).
  const shown = !!file && file !== was && file !== now && p.accountChange.includes(file);
  const lines = [
    p.accountWas && was === now ? 'The last 4 digits are the same. The bank or the rest of the number was typed differently.' : '',
    p.accountWas && p.accountChangedBy ? `Changed by ${p.accountChangedBy}.` : '',
    p.accountChange ? `${shown ? '' : `${p.accountChange}. `}Every approver sees this before approving.` : '',
  ].filter(Boolean).map((s) => `<p>${esc(s)}</p>`).join('');
  return clearStop('bad', p.accountWas ? 'The bank account changed' : 'This is not the account on file',
    `${pairs.map((x) => acctPair(x, now)).join('')}${lines}${called ? '' : `<p><b>${esc(say)}</b></p>`}${cell && !called ? `<a class="btn" href="tel:${esc(String(cell).replace(/[^\d+]/g, ''))}">${icon('phone')} Phone the family</a>` : ''}${extra}`, { cls: 'ppchg' });
}

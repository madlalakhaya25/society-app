// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.41.0, Fix the money: the words (pure, tested with made-up data). The page is fixmoney.js. Every fix has the same three steps:
// Check (a dry run on the server, nothing is saved), Send for approval (with why), and a different full admin approves. The check's
// answer differs per fix, so checkText turns each one into the same shape for the one shared list: a line at the top, the rows that
// are OK to send, then the rows left (by hand, waiting, gone) with why. Only record numbers (BP, P, L, C, F), dates and amounts are
// shown, never names; the money-out hints also show the bank line's own words, as the bank statement check does (admins only).
import { R, fmtDate } from './format.js';
import { bankRepairText } from './bankrepair.js';
import { holdChainText } from './holdchain.js';
import { usedLineText } from './usedline.js';

/** The groups, in the order the page shows them (the server's lib/fixmoney.js has the same). */
export const GROUPS = Object.freeze([
  ['bank', 'Bank lines'], ['payments', 'Payments'], ['credit', 'Credit'], ['holds', 'Support holds'], ['out', 'Money out'],
]);
/**
 * The fixes: [id, group, title, the server call that checks and asks, the fix kind]. The same as lib/fixmoney.js TOOLS (a unit test
 * checks), plus what this page needs: the call that drops a suggestion ('' when there are no suggestions) and the Why placeholder.
 */
export const TOOLS = Object.freeze([
  ['bankLines', 'bank', 'Bank lines on the wrong payment', 'adminBankRepair', 'bankRepair'],
  ['moneyOut', 'out', 'Money out not in the ledger', 'adminBookOut', 'bookOut'],
  ['usedLine', 'credit', 'Credit used, but no "Used for" line', 'adminUsedLineRepair', 'usedLine'],
  ['holdChain', 'holds', 'Support holds after a restore', 'adminHoldChainRepair', 'holdChain'],
]);
/** 2.92.6, checks made simple: the repairs whose rows are hidden on Checks on all records (their work is done; the server keeps them). */
export const HIDDEN_TOOLS = Object.freeze(['usedLine', 'holdChain']);
export const DROP = Object.freeze({ bankLines: 'adminBankRepairDrop', moneyOut: 'adminBookOutDrop' });
export const PLACEHOLDER = Object.freeze({
  bankLines: 'Nightly bank check: lines tied to the wrong payment, copies',
  moneyOut: 'Bank statement: costs, bank charges and fees not in the ledger',
  usedLine: 'Money check: credit used, no "Used for" line',
  holdChain: 'Holds after a payment was restored',
});
/** What each fix does, in one line under its title. */
export const ABOUT = Object.freeze({
  bankLines: 'Claude suggests, for each payment it can explain, a bank line to move to the right payment, or a payment to undo that is the same money as another.',
  // 2.93.0 (fewer money tools): the one place for any bank line that is no member's money, money in with no member (bank interest) too.
  moneyOut: 'Bank lines that are no member\'s money and not in the ledger yet: money that left the bank (society costs, bank charges, a bank fee on a payment to a family) and money in with no member (bank interest). Each bank line is booked once, for its exact amount. A payment to a family is not booked here: it is in the ledger when it is marked paid.',
  usedLine: 'Credit paid a contribution, but the credit history has no "Used for" line. One line is added for each; nobody\'s credit changes.',
  holdChain: 'After a payment was restored, a later support hold is checked again with all of the member\'s payments. No money or credit changes.',
});

const plural = (k, one, many) => `${k} ${k === 1 ? one : many}`;
const rows = (list, text, drop) => list.map((x, i) => ({ text: text[i], ...(drop && x.id && !/^dropped by /.test(x.why || '') ? { id: x.id } : {}) }));

/** One money-out booking in a line: its number, what it books, why it is not OK (when it is not) and who suggested it. */
export function bookingLine(x) {
  return [x.id, x.words, x.why, x.by ? `suggested by ${x.by}` : ''].filter(Boolean).join(' · ');
}

/**
 * What one fix's check found, in the same shape for every fix (pure): { head, ok: [{ text, id? }], parts: [{ title, items: [{ text,
 * id? }] }], later, ready (how many can be sent now), waiting (the F-… already asked, or '') }. An id is given where the row can be
 * dropped. r: that fix's check answer (dryRun).
 */
export function checkText(id, r) {
  const d = r || {};
  const waiting = d.waiting || '';
  if (id === 'bankLines') {
    const x = bankRepairText(d);
    return { head: x.head, ok: rows(d.okRows || [], x.ok, true), later: x.later, ready: (d.okRows || []).length, waiting,
      parts: [['By hand', rows(d.hand || [], x.hand, true)], ['Gone: dropped, or the records changed', rows(d.gone || [], x.gone, false)]].filter(([, l]) => l.length).map(([title, items]) => ({ title, items })) };
  }
  if (id === 'moneyOut') {
    const ok = d.okRows || [];
    const part = (title, list, drop) => ({ title, items: list.map((x) => ({ text: bookingLine(x), ...(drop ? { id: x.id } : {}) })) });
    return { head: ok.length ? `${plural(ok.length, 'booking is', 'bookings are')} OK. ${d.summary || ''}`.trim() : 'Nothing to send: no booking is OK now.',
      ok: ok.map((x) => ({ text: bookingLine(x), id: x.id })), later: d.later ? `${d.later} more OK bookings after these are approved: check again then.` : '', ready: ok.length, waiting,
      parts: [part('By hand', d.hand || [], true), part('Waiting for the payout to be marked paid', d.wait || [], true), part('Gone: dropped, or already booked', d.gone || [], false)].filter((p) => p.items.length) };
  }
  if (id === 'usedLine') {
    const x = usedLineText(d);
    return { head: x.head, ok: x.fix.map((text) => ({ text })), later: x.later, ready: (d.fix || []).length, waiting,
      parts: x.refuse.length ? [{ title: 'Not fixed, check by hand', items: x.refuse.map((text) => ({ text })) }] : [] };
  }
  if (id === 'holdChain') {
    const x = holdChainText(d);
    return { head: x.head, ok: x.fix.map((text) => ({ text })), later: x.later, ready: (d.fix || []).length, waiting,
      parts: [['Later holds left as they are', x.keep], ['Not changed, check by hand', x.refuse]].filter(([, l]) => l.length).map(([title, l]) => ({ title, items: l.map((text) => ({ text })) })) };
  }
  return { head: '', ok: [], parts: [], later: '', ready: 0, waiting };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "2026-11" → "Nov 2026". */
export const monthWords = (m) => { const [y, n] = String(m || '').split('-'); return MONTHS[Number(n) - 1] ? `${MONTHS[Number(n) - 1]} ${y}` : String(m || ''); };
const c2 = (n) => Math.round(Number(n || 0) * 100) / 100;

/**
 * The money-out bank lines not suggested yet (the check's hints), as what a super admin can tap (pure): { lines: [{ key, part, text,
 * fee? ({ text: a button "Bank fee on C-… part n (R…)", note, row }), cost (a button "Society cost") }], months: [{ month, text, lines, amount, row }] (one
 * "Bank charges for Nov 2026" button each, for the lines that look like charges). row is what adminBookOutSuggest gets.
 */
export function hintRows(hints) {
  const list = Array.isArray(hints) ? hints : [];
  const lines = list.map((h) => {
    const what = `${fmtDate(h.d)} · ${R(h.amount)}${h.part === 'fee' ? ' (the fee column)' : h.part === 'in' ? ' in' : ''}${h.desc ? ` · ${h.desc}` : ''}`;
    const fee = h.fee && h.part === 'out' ? { text: `Bank fee on ${h.fee.part ? `${h.fee.request} part ${h.fee.part}` : h.fee.request} (${R(h.fee.amount)})`,
      note: `It looks like ${h.fee.part ? `part ${h.fee.part} of ${h.fee.request}` : `the payment to the family for ${h.fee.request}`} plus a bank fee of ${R(h.fee.amount)}${h.fee.waiting ? ' (not marked paid yet: the fee can be booked once it is)' : ''}.`,
      row: { kind: 'payoutFee', lineKey: h.key, request: h.fee.request, part: h.fee.part || 0, amount: c2(h.fee.amount), reason: `Bank fee on the payment to the family for ${h.fee.request}, from the bank statement` } } : null;
    // 2.93.0: money in with no member (the bank's interest wording): one tap suggests it as bank interest.
    const interest = h.part === 'in' ? { kind: 'moneyIn', lineKey: h.key, amount: c2(h.amount), reason: 'Bank interest, from the bank statement' } : null;
    return { key: h.key, part: h.part, text: what, ...(fee ? { fee } : {}), ...(interest ? { interest } : {}), cost: h.part === 'out' ? { kind: 'cost', lineKey: h.key, amount: c2(h.amount) } : null };
  });
  const byMonth = new Map();
  for (const h of list.filter((x) => x.looksLikeCharge)) {
    const m = String(h.month || String(h.d || '').slice(0, 7));
    if (!byMonth.has(m)) byMonth.set(m, []);
    byMonth.get(m).push(h);
  }
  const months = [...byMonth.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([month, hs]) => {
    const amount = c2(hs.reduce((t, h) => t + c2(h.amount), 0));
    return { month, lines: hs.length, amount, text: `Bank charges for ${monthWords(month)}: ${plural(hs.length, 'line', 'lines')}, ${R(amount)}`,
      row: { kind: 'charges', month, lines: hs.map((h) => ({ key: h.key, part: h.part })), amount, reason: `Bank charges for ${monthWords(month)}, from the bank statement` } };
  });
  return { lines, months };
}

/**
 * 2.47.0: a nightly check that found something, as a row: [short title, what is wrong in one sentence, the button's words, the page
 * it opens]. The steps (What to do) are nightcheck.js WHAT_TO_DO. The full title and the numbers it found are inside the row.
 */
export const CHECK_ROW = Object.freeze({
  ledger: ['Ledger and records differ', 'The money ledger does not match a payment, a payment to a family, other money or a refund.', 'Open the money ledger', 'ledger'],
  // 2.56.0: the bank and the app over the last statement, explained group by group, is Bank vs app.
  closed: ['A closed month has changed', 'The two sides of a closed month are not what they were when it was closed. Look at what changed; to put something right in it, two admins re-open it first.', 'Open Bank and app', 'bankgap'], // 2.107.0
  statement: ['The bank and the app do not agree', 'The bank has money the app does not have, or the app has money the bank does not have. Each side must be R50 or less.', 'Open Bank and app', 'bankgap'],
  bank: ['Payments not seen in the bank', 'These payments were confirmed, but no bank line is linked to them.', 'Open the statement', 'bankgap'],
  // 2.103.0: about the records and the backup, with no page of their own to open.
  outside: ['Changed outside the app', 'A record was changed straight in the database. Ask who made this change and why.', '', ''],
  backup: ['No backup last night', 'The nightly backup did not run. Tell the owner today.', '', ''],
  // 2.92.4: Claude's notes are in This statement, Explained (Note kept), where each can be taken off.
  robotLines: ['Bank lines Claude set aside', 'Claude marked these bank lines as dealt with. An admin should look at them.', 'Open the notes', 'bankgap'],
  credit: ['Credit does not add up', 'A member\'s money paid ahead is not the same as their credit history.', 'Find the member', 'find'],
  calls: ['Paid, but no payment behind it', 'A contribution is marked paid with no confirmed payment or credit for it.', 'Find the member', 'find'],
  fee: ['Joining fee with no payment', 'A joining fee is marked paid with no confirmed payment for it.', 'Find the member', 'find'],
  collected: ['Contribution total is wrong', 'What a contribution collected is not the same as its confirmed payments.', 'Open Money', 'calls'],
  paidOut: ['Family paid more than collected', 'A family received more than its contribution has collected now (and was given), or more than the limit.', 'Open Money', 'calls'],
  parts: ['Part payments do not add up', 'Money kept towards a contribution is not what the member\'s confirmed payments left.', 'Find the member', 'find'],
  twoOpen: ['Two contributions for one request', 'More than one contribution was opened for the same support request.', 'Open Money', 'calls'],
  stopped: ['Stopped contribution not finished', 'Something is still left on a contribution that was stopped. The app tries again by itself. Do not pay the family.', 'Open Money', 'calls'],
  boost: ['Help to finish does not add up', 'What members gave a family, or got back, is not the same as their credit history.', 'Open Money', 'calls'],
  early: ['Early help does not add up', 'Money kept for Help to finish is not the same as the member\'s credit history.', 'Find the member', 'find'],
});

/** The quick wins (26 Dec 2026): where a check's button opens This statement (a section of bankplaces.js ACTIONS), so it lands on the item. */
export const CHECK_AT = Object.freeze({ bank: 'find', robotLines: 'noted' });
/**
 * The quick wins: the one button of a check that found something, landing on the thing (pure): { label, go, tab? } or { label, bp }, or
 * null. A check about a member opens that member when it found one; when it found several, their BP numbers are the buttons.
 */
export function checkGo(id, bps = []) {
  const r = CHECK_ROW[id];
  if (!r || !r[3]) return null;
  if (r[3] === 'find') return bps.length === 1 ? { label: `Open ${bps[0]}`, bp: bps[0] } : bps.length ? null : { label: r[2], go: 'find' };
  return { label: r[2], go: r[3], ...(CHECK_AT[id] ? { tab: CHECK_AT[id] } : {}) };
}

/**
 * 2.47.0: the page as one short list, one line per problem, in the order of the GROUPS (pure): [{ key, kind ('tool' or 'check'),
 * title, count, waiting, item }]. waiting: it was sent and waits for a different full admin. What waits is approved in Approvals, not
 * here.
 */
export function problemRows(o) {
  return groupsOf(o).flatMap((g) => [
    ...g.checks.map((c) => ({ key: `c-${c.id}`, kind: 'check', title: (CHECK_ROW[c.id] || [c.title])[0], count: c.count, waiting: false, item: c })),
    ...g.tools.map((t) => ({ key: `t-${t.id}`, kind: 'tool', title: t.title, count: t.count, waiting: !!t.waiting, item: t })),
  ]);
}
/** "3 things to fix", for the top of the page (pure). */
export const toFix = (k) => (k ? plural(k, 'thing to fix', 'things to fix') : 'Nothing to fix now');
/** How many checks are fine: the fixes with nothing to do and the nightly checks that passed (pure). */
export const fineCount = (o) => ((o && o.clear) || []).length + Number((o && o.check && o.check.passed) || 0);

/** The GROUPS that have something (a fix, a failed nightly check or a fix waiting), in order (pure). */
export function groupsOf(o) {
  const x = o || {};
  return GROUPS.map(([id, title]) => ({ id, title,
    tools: (x.tools || []).filter((t) => t.group === id), checks: (x.checks || []).filter((c) => c.group === id), waiting: (x.waiting || []).filter((w) => w.group === id) }))
    .filter((g) => g.tools.length || g.checks.length || g.waiting.length);
}

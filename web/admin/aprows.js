// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Approvals (approvals.js), the one page for everything that waits for a yes: which tab and which section each thing goes in, its title in
// plain words, and how one record that is in two lists shows once. Pure (no page access): tests/unit/aprows.test.mjs checks it.
// Nothing here decides who may accept or confirm: that comes with each row from the server (approvals.js rowState), from To do
// (todo.js approvalParts) or from Families to pay (adminux.js payoutStage), and the server checks every tap again.
// A family payment is a door only (familyDoors): it is approved on its own card in Families to pay, always by two people (the owner,
// 26 Dec 2026). It never has a tick box, and no button here approves it.
import { esc, R, nameCase, fmtDate } from './format.js';
import { payoutStage, letterChanged, isFamilyFix } from './adminux.js';
import * as parts from './parts.js';

export const TABS = Object.freeze([['me', 'For me'], ['others', 'With others'], ['done', 'Done']]);
/** The sections of For me, in order. One-admin and two-admin things are never in the same section. */
export const SECTIONS = Object.freeze([['family', 'Families: open to approve'], ['money', 'Moves money: open each one first'], ['records', 'No money moves'], ['one', 'Confirm with one tap']]);
/** Where an old To do list, or an old link, opens on this page: [tab, section]. */
const PLACE = { second: ['me', ''], fixes: ['me', ''], cells: ['me', 'records'], payouts: ['me', 'family'], mine: ['others', ''], others: ['others', ''], done: ['done', ''],
  confirm: ['me', 'one'], payerlinks: ['me', 'one'], oldfixes: ['me', 'one'], credits: ['me', 'one'], extra: ['me', 'one'],
  seen: ['me', 'records'], othermoney: ['me', 'money'] }; // 2.92.6: Claude's seen marks (were on the Nightly check page), other money (the ledger)
export const placeOf = (name) => PLACE[name] || ['me', ''];

/* ---------------- titles: what is wrong first, in plain words ---------------- */

// 2.91.7: topUp, undoInsideCopy and untieSecondLine are retired (none was made); their titles stay so an old row reads.
const PROP = { setAmount: 'Wrong amount', amountDown: 'Put the amount right', topUp: 'Paid more than recorded', putBack: 'Put a change back', removeCopy: 'Recorded twice: remove one', tieHandMoney: 'Join to bank line',
  setMethod: 'Wrong way of paying', moveToLine: 'On the wrong bank line', declinePending: 'Turn down a payment', bookBankLine: 'Not in the ledger yet',
  undoInsideCopy: 'Recorded twice: undo one', untieSecondLine: 'On two bank lines', setPaidDate: 'Wrong paid date',
  undoCounted: 'Counted, not their money', pairCorrection: 'Pair a correction' }; // 2.105.0
const GROUP = { tus: 'Paid more than recorded', tuw: 'Paid more than recorded', tie: 'Join to bank line', undo: 'Recorded twice: undo one', seen: 'Claude saw it in the bank' };
const FIX = { undoPayment: 'Undo a payment', undoClosedPayment: 'Undo a payment', reversePayment: 'Reverse a payment', undoCopies: 'Recorded twice: undo', moveLine: 'On the wrong bank line', askedDay: 'Wrong day a person was asked for',
  waitFrom: 'Start of the waiting period', wait3From: 'Start of the three months’ waiting', restorePayment: 'Undone by mistake: put it back', usedLine: 'Missing "Used for" line', holdChain: 'Support holds to correct', bankRepair: 'Bank lines to put right',
  bookOut: 'Money out not in the ledger', takeCredit: 'Take credit off', earlyHelp: 'Keep early help', earlyBack: 'Give early help back', earlyMore: 'Add left-over early help', moveHelp: 'Move help to another family', finalEarly: 'Final early payment', tieLines: 'Join to bank line', tieBatch: 'Join cash to its batch', joinFees: 'Joining fees group',
  kinTakeover: 'The next of kin takes over', kinUndo: 'Put a takeover back', leftUndo: 'Marked as left by mistake', otherCorrect: 'Money out to correct', stopCall: 'Stop a wrong request',
  untieHand: 'Take a bank line off', joinHand: 'Join to money added by hand', overBanked: 'Pay more than the bank shows', paidDate: 'Wrong paid date', fixProof: 'Proof to add', memberLeft: 'Mark a member as left', closeRemove: 'Close a contribution',
  closeMonth: 'Close a month', reopenMonth: 'Re-open a month', // 2.107.0: records, no money moves
  undoOther: 'Undo other money' }; // 2.91.1: under Moves money (not a RECORD_FIX)
/** 2.117.0: joinHand is also other money in matched to its bank line (the server's line says so). */
export const fixTitle = (f) => ((f || {}).kind === 'joinHand' && /^(F-\d+ )?Match /.test(String(f.summary || '')) ? 'Match other money to its bank line' : '') || FIX[(f || {}).kind] || String((f || {}).label || 'A fix');
/** "R100 to R75" out of the server's one line about a proposal, or ''. */
const fromTo = (what) => { const m = /(R[\d ,.]*\d) to (R[\d ,.]*\d)/.exec(String(what || '')); return m ? `${m[1]} to ${m[2]}` : ''; };
/** A row of the inbox, in a few words. A kind this page does not know yet shows the server's own line. */
export function rowTitle(r) {
  const x = r || {};
  if (x.group === 'prop') {
    const t = PROP[x.kind], ft = ['setAmount', 'amountDown', 'topUp'].includes(x.kind) ? fromTo(x.what) : '';
    return t ? (ft ? `${t}: ${ft}` : t) : String(x.what || '');
  }
  if (x.group === 'rep') return /^Undo/.test(String(x.what)) ? 'Recorded twice: undo one' : 'On the wrong bank line';
  if (x.group === 'fix') return x.fixKind ? fixTitle({ kind: x.fixKind, summary: x.what }) : String(x.what || '');
  if (x.group === 'flag') return String(x.what || '').replace(/^F-\d+\s*/, '').replace(/\s*\b(?:BP|P)-\d+\b/g, '').trim() || 'Look at this';
  if (x.group === 'ask') return 'Claude could not fix this';
  return GROUP[x.group] || String(x.what || '');
}
/** The code shown small and grey: Claude's proposal, fix, flag or ask by its own number, else the payment it is about. */
export function rowCode(r) {
  const x = r || {};
  if (['prop', 'fix', 'flag', 'ask'].includes(x.group)) return String(x.no || '');
  return String(x.payNo || (/\bP-\d{4,6}\b/.exec(String(x.what || '')) || [])[0] || x.no || '');
}

/* ---------------- where a row goes ---------------- */

/** Fixes that change records only. Anything else, or a kind not known here, is under "Moves money" (the careful side). */
const RECORD_FIX = Object.freeze(['moveLine', 'askedDay', 'waitFrom', 'wait3From', 'usedLine', 'holdChain', 'tieLines', 'tieBatch', 'joinFees', 'kinTakeover', 'kinUndo', 'leftUndo', 'untieHand', 'joinHand', 'closeMonth', 'reopenMonth']);
export const fixSection = (f) => (isFamilyFix(f) ? 'family' : RECORD_FIX.includes((f || {}).kind) ? 'records' : 'money');
/** The section of an inbox row: what it changes (the server's word). Claude's flags and asks are only looked at, by one admin. */
export const rowSection = (r) => (['flag', 'ask'].includes((r || {}).group) || (r || {}).next === 'dismiss' ? 'one' : (r || {}).changes === 'records' ? 'records' : 'money');
/**
 * For me, or with others: from what the server says this admin can do with the row now (rowState). A row that waits for another admin,
 * or that this admin may not take, is with others, unless the page still offers something on it (turn down, dismiss, its own card).
 */
export function rowTab(r) {
  const x = r || {};
  if (x.state === 'yours') return 'others';
  if (['waiting', 'blocked'].includes(x.state)) return x.stuck || x.dismiss || x.mayOverride ? 'me' : 'others';
  return 'me';
}

/**
 * 2.93.1: what only a proposal's card on Claude's proposals had, now on its opened row here: { takeBack, down }. takeBack: a super admin
 * may take back another admin's accept (the server's mayUnaccept 'super'). down: this admin can take no step on it (their own ask, such
 * as a put-back, or one for another admin) but, as every full admin, may still turn it down. Never for one they accepted: they take
 * their accept back first.
 */
export function cardActs(r) {
  const x = r || {}, prop = x.group === 'prop';
  return { takeBack: prop && x.mayUnaccept === 'super', down: prop && !x.tick && !x.dismiss };
}

/**
 * 2.93.3 (the owner, 26 Dec 2026: 96 seen marks and no way to do several at once): one of Claude's seen marks as a row that can be ticked,
 * in the shape of an inbox row, or null when it is one at a time: this admin cannot take the step (block), it is done, or the payment
 * still waits for a check. x: a mark of adminWaitingMoney. why: when it was paid and which statement Claude saw it on, to find it there.
 */
export function markRow(x) {
  const m = x || {}, day = (d) => fmtDate(d) || d || '?';
  if (m.block || m.done || !['accept', 'confirm'].includes(m.step)) return null;
  return { key: `seen:${m.no}`, group: 'seen', no: m.no, payNo: m.no, bps: [m.bp].filter(Boolean), amount: Number(m.amount || 0), what: GROUP.seen, changes: 'records',
    next: m.step, state: m.step, tick: m.step, chip: m.step === 'confirm' ? `Accepted by ${m.acceptedBy || 'an admin'}` : '',
    why: `Paid ${day(m.paidOn)}. Statement ${day(m.from)} to ${day(m.to)}.` };
}

/** A row of the inbox that is about a family payment: never a row here, only a door (familyFixes, familyDoors). */
const familyRow = (r) => !!r && r.group === 'fix' && isFamilyFix({ kind: r.fixKind });
/** The requests to pay a family more than the bank shows, from To do's list and from the inbox, each once: [{ x, mine }]. */
export function familyFixes(rows, fixes) {
  const out = (fixes || []).filter((f) => f && isFamilyFix(f.x) && !f.x.done), seen = new Set((fixes || []).map((f) => f.x.no));
  return out.concat((rows || []).filter((r) => familyRow(r) && !seen.has(r.no)).map((r) => ({ x: { no: r.no, kind: r.fixKind, summary: r.what }, mine: rowTab(r) === 'others' })));
}

/**
 * Everything on the page, each record once: [{ key, src, tab, sec, title, who, more, code, amount, … }].
 * rows: the inbox (adminApprovals). p: To do's lists (todo.js approvalParts): fixes [{ x, i, mine }], old [{ x, i }], cells
 * [{ x, i, mine }], credits [{ x, i }], extra [{ x, i }], payers (how many), and (2.92.6, adminWaitingMoney) seen [{ x, i }] and
 * others [{ x, i, mine }]. A fix that is in the inbox and in To do shows once, as its
 * inbox row, with To do's card (all its evidence and buttons) in it. A decided one stays where it was, marked done, until the page is
 * opened again.
 */
export function allItems(rows, p) {
  const t = p || {}, out = [], fixes = new Map((t.fixes || []).map((f) => [f.x.no, f]));
  for (const r of (rows || []).filter((v) => !familyRow(v))) {
    const f = r.group === 'fix' ? fixes.get(r.no) : null;
    if (f) fixes.delete(r.no);
    const bps = r.bps || [];
    out.push({ key: r.key, src: 'inbox', r, ...(f ? { f } : {}), tab: f && !f.mine ? 'me' : rowTab(r), sec: rowSection(r), title: rowTitle(r), who: bps[0] || '', more: Math.max(0, bps.length - 1), code: rowCode(r), amount: Number(r.amount || 0), done: !!(f && f.x.done) });
  }
  for (const f of [...fixes.values()].filter((v) => !isFamilyFix(v.x))) {
    const bps = f.x.bps || [];
    out.push({ key: `fix:${f.x.no}`, src: 'fix', f, tab: f.mine ? 'others' : 'me', sec: fixSection(f.x), title: fixTitle(f.x), who: f.x.bp || bps[0] || '', more: Math.max(0, bps.length - 1), code: f.x.no, amount: 0, done: !!f.x.done });
  }
  for (const c of t.cells || []) out.push({ key: `cell:${c.x.no}`, src: 'cell', c, tab: c.mine ? 'others' : 'me', sec: 'records', title: 'New cellphone number', who: c.x.bp || '', name: c.x.member || '', more: 0, code: c.x.no || '', amount: 0, done: !!c.x.done });
  for (const f of t.old || []) out.push({ key: `fix:${f.x.no}`, src: 'fix', f, tab: 'me', sec: 'one', title: fixTitle(f.x), who: f.x.bp || '', more: 0, code: f.x.no, amount: 0, done: !!f.x.done });
  for (const c of t.credits || []) out.push({ key: `credit:${c.x.no}`, src: 'credit', c, tab: 'me', sec: 'one', title: Number(c.x.amount) < 0 ? 'Take money paid ahead off' : 'Add money paid ahead', who: c.x.bp || '', name: c.x.member || '', more: 0, code: c.x.no || '', amount: Math.abs(Number(c.x.amount || 0)) });
  for (const a of t.extra || []) out.push({ key: `extra:${a.x.id}`, src: 'extra', a, tab: 'me', sec: 'one', title: `${a.x.days} extra ${Number(a.x.days) === 1 ? 'day' : 'days'} to pay`, who: a.x.bp || '', more: 0, code: a.x.callId || '', amount: 0 });
  // 2.92.6, checks made simple: Claude's "seen in the bank" marks (one full admin says yes or no) and other money waiting for a
  // different full admin (Confirm, or Reject with a reason), which were on the Nightly check page and the money ledger.
  // 2.92.6 (the owner, 26 Dec 2026: Claude's seen marks need a second admin): in a two-admin section, never in Confirm with one tap (one admin).
  // 2.93.3: r (markRow) when this admin can tick it; without it the row is opened and decided by itself, as before.
  for (const s of t.seen || []) { const r = s.mine ? null : markRow(s.x); out.push({ key: `seen:${s.x.no}`, src: 'seen', s, ...(r ? { r } : {}), tab: s.mine ? 'others' : 'me', sec: 'records', title: GROUP.seen, who: s.x.bp || '', more: 0, code: s.x.no || '', amount: Number(s.x.amount || 0), done: !!s.x.done }); }
  for (const m of t.others || []) out.push({ key: `other:${m.x.no}`, src: 'other', m, tab: m.mine ? 'others' : 'me', sec: 'money', title: m.x.dir === 'in' ? 'Money in to confirm' : 'Money out to confirm', who: '', more: 0, code: [m.x.no, m.x.reason].filter(Boolean).join(' · '), amount: Number(m.x.amount || 0), done: !!m.x.done });
  if (t.payers) out.push({ key: 'payers:all', src: 'payers', n: t.payers, tab: 'me', sec: 'one', title: 'Who pays for whom', who: '', more: 0, code: `${t.payers} to check`, amount: 0 });
  return out;
}
/**
 * 2.92.9 (the review of #364): why a row without an inbox record waits with others. A seen mark says the panel's own reason (the server's
 * block: you accepted it, Claude works for you, or your own membership); other money you recorded waits for a different admin.
 */
export const othersChip = (it) => (it && it.src === 'seen' && it.s && it.s.x && it.s.x.block ? it.s.x.block : 'Asked by you · waiting for a second admin');

/**
 * The same row on the money ledger and Record a payment: what it is in bold, the amount at the right, the rest small and grey, then
 * its buttons. title, sub, amount and cls are plain words (escaped here); acts is HTML.
 */
export const moneyRow = ({ title, sub = '', amount = '', cls = '', acts = '' }) => `<div class="apline nt"><p class="mhead"><span>${esc(title)}</span>${amount ? `<b class="amt${cls ? ' ' + esc(cls) : ''}">${esc(amount)}</b>` : ''}</p>${sub ? `<p class="muted mdesc">${esc(sub)}</p>` : ''}${acts}</div>`;

/* ---------------- family payments: doors only ---------------- */

/** Why a family payment cannot be approved right now, in a few words, or ''. */
export const familyStop = (x) => {
  const p = (x && x.payout) || {};
  if (((x || {}).partsStop || {}).stopped) return 'Payments stopped';
  if (parts.callLocked(p)) return 'Account changed: phone the family first';
  if (letterChanged(x)) return 'Bank letter changed: fill it in again';
  return p.accountWas ? 'Account changed: check it' : '';
};
/**
 * The family payments waiting for an approval: [{ no, who, amount, got, need, me, stop, fix? }]. me: this admin is one of those still to
 * approve (adminux.js payoutStage). fixes: the requests to pay more than the bank shows (familyFixes), which are decided there too.
 */
export function familyDoors(requests, approvers, me, fixes = []) {
  const doors = (requests || []).map((x) => {
    const st = payoutStage(x, approvers, me);
    if (!st || st.key !== 'approve') return null;
    const p = x.payout;
    return { no: x.no, who: nameCase(x.person || ''), amount: Number(p.amount || 0) + Number(p.fee || 0), got: parts.approvedBy(p, approvers).length, need: parts.approvalsNeeded(approvers) || parts.APPROVALS_NEEDED, me: st.me, stop: familyStop(x) };
  }).filter(Boolean);
  for (const f of fixes || []) {
    const no = (/\bC-\d+\b/.exec(`${f.x.key || ''} ${f.x.summary || ''}`) || [])[0] || '';
    doors.push({ no: no || f.x.no, who: fixTitle(f.x), amount: 0, got: null, need: 0, me: !f.mine, stop: '', fix: f.x.no });
  }
  return doors;
}
/** One family payment: a door to its card in Families to pay. Nothing to tick, nothing to approve here. */
export function doorHtml(d) {
  const line = d.fix ? `${d.no === d.fix ? '' : `${d.no} · `}${d.fix}` : d.no;
  const st = d.got == null ? 'waiting for an approval' : `${d.got} of ${d.need} approved`;
  return `<button type="button" class="aprb apdoor" data-go="topay" data-open="${esc(d.no)}" data-apdoor="${esc(d.fix || d.no)}"><span class="mhead"><span>${esc(d.who || 'Family payment')}</span>${d.amount ? `<b class="amt">${esc(R(d.amount))}</b>` : ''}<svg class="i chev" aria-hidden="true"><use href="#i-chev"/></svg></span>
    <span class="muted mdesc">${esc(line)} · ${esc(st)}</span>${d.stop ? `<small class="apst"><span class="apchip stop">${esc(d.stop)}</span></small>` : ''}</button>`;
}

/** How many wait in each tab (a decided one is not counted): { me, others }. */
export function tabCounts(items, doors) {
  const n = (tab) => (items || []).filter((x) => x.tab === tab && !x.done).reduce((s, x) => s + (x.src === 'payers' ? x.n : 1), 0);
  return { me: n('me') + (doors || []).filter((d) => d.me).length, others: n('others') + (doors || []).filter((d) => !d.me).length };
}

/**
 * The quick wins (26 Dec 2026, "one Approvals door and one number"): the page's own tab counts, { me, others }, from the inbox rows and
 * To do's lists, exactly as the page counts its For me and With others tabs (approvals.js paint). To do's Approvals line and Money's
 * Approvals row show `me`, so the three numbers are always the same. rows: the inbox (adminApprovals); p: todo.js approvalParts();
 * requests: To do's support requests; approvers: the owner's list; me: { email }.
 */
export const pageCounts = (rows, p, requests, approvers, me) => tabCounts(allItems(rows, p), familyDoors(requests, approvers, me, familyFixes(rows, (p || {}).fixes)));

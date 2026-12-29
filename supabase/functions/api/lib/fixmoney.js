// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.41.0, Fix the money (the owner, 21 December 2026: the repair section "needs to be architected properly into a cool, simple and
// easy to understand section"). One page in More instead of Repair tools > Advanced: it lists only what is wrong now, each with a
// count and one line in plain words, grouped by what an admin sees (bank lines, payments, credit, holds, money out), and the fixes
// waiting for a second admin. Every fix keeps its own server rules and the same three steps: Check (a dry run, nothing saved), Send
// for approval (with why), and a different full admin approves (fixes.js). These are the pure rules (tested with made-up data): what
// each repair's dry run means in a line. lib/adminfixmoney.js runs the dry runs and reads the waiting fixes.

/** The groups, in the order the page shows them, in an admin's words. */
export const GROUPS = Object.freeze([
  ['bank', 'Bank lines'], ['payments', 'Payments'], ['credit', 'Credit'], ['holds', 'Support holds'], ['out', 'Money out'],
]);
/**
 * The repairs on the page: [id, group, title, the server call that checks and asks, the fix kind it asks for]. The admin site has
 * the same list (web/admin/fixmoney.js TOOLS); a unit test checks they agree.
 */
export const TOOLS = Object.freeze([
  ['bankLines', 'bank', 'Bank lines on the wrong payment', 'adminBankRepair', 'bankRepair'],
  ['moneyOut', 'out', 'Money out not in the ledger', 'adminBookOut', 'bookOut'],
  ['usedLine', 'credit', 'Credit used, but no "Used for" line', 'adminUsedLineRepair', 'usedLine'],
  ['holdChain', 'holds', 'Support holds after a restore', 'adminHoldChainRepair', 'holdChain'],
]);
/** Which group each nightly money check (nightcheck.js CHECKS) belongs to, so its problems show with the fixes for them. 2.56.0: the
 * statement check's row opens Bank vs app (web/admin/fixtext.js). */
export const CHECK_GROUP = Object.freeze({ outside: 'out', backup: 'out', ledger: 'out', statement: 'out', closed: 'out', bank: 'bank', robotLines: 'bank', credit: 'credit', calls: 'payments', fee: 'payments', collected: 'payments', paidOut: 'payments', parts: 'payments', twoOpen: 'payments', stopped: 'payments', boost: 'credit', early: 'credit' });
/** The fixes waiting for a second admin that this page counts (approved in To do > Needs your approval), with their group. */
export const WAITING_KINDS = Object.freeze({ bankRepair: 'bank', moveLine: 'bank', tieLines: 'bank', tieBatch: 'bank', joinFees: 'bank', undoPayment: 'payments', undoClosedPayment: 'payments', reversePayment: 'payments', restorePayment: 'payments', usedLine: 'credit', holdChain: 'holds', bookOut: 'out', closeMonth: 'out', reopenMonth: 'out', earlyHelp: 'credit', earlyBack: 'credit', earlyMore: 'credit', moveHelp: 'credit' });

const c2 = (n) => Math.round(Number(n || 0) * 100) / 100;
/** "R10,525.40", "R1,100": rands with a comma between thousands, cents only when there are any. */
export const R = (v) => { const x = c2(v), [i, f] = Math.abs(x).toFixed(2).split('.'); return `${x < 0 ? '-' : ''}R${i.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}${f === '00' ? '' : `.${f}`}`; };
/** 2.49.0: the most things found by one check that the page lists (each is one closed line). */
export const MAX_CASES = 20;
/** The members a repair's rows are about (their BP numbers), in order (pure). */
export const rowBps = (d) => [...new Set(['okRows', 'hand', 'fix', 'refuse', 'wait'].flatMap((k) => (Array.isArray((d || {})[k]) ? d[k] : [])).map((r) => String((r && r.bp) || '')).filter((b) => /^BP-\d{4}$/.test(b)))].sort();
const n = (k, one, many) => `${k} ${k === 1 ? one : many}`;
const byHand = (h) => (h ? ` (${h} to check by hand)` : '');

/**
 * What one repair's dry run means (pure): { count (0: nothing to fix, the tool is folded into All clear), line (plain words),
 * ready (how many can be sent for approval now) }. dry: that repair's dry run answer.
 */
export function toolLine(id, dry) {
  const d = dry || {};
  if (id === 'bankLines') {
    const ok = d.okRows || [], hand = (d.hand || []).length, moves = ok.filter((r) => r.kind === 'move').length, undos = ok.length - moves;
    const bits = [];
    if (moves) bits.push(`${n(moves, 'bank line is', 'bank lines are')} on the wrong payment`);
    if (undos) bits.push(`${n(undos, 'payment is', 'payments are')} the same money as another`);
    const count = ok.length + hand;
    return { count, ready: ok.length, line: count ? `${bits.join(', ') || n(hand, 'bank line suggestion needs', 'bank line suggestions need')}${bits.length ? byHand(hand) : ' a check by hand'}.`.replace(/^./, (c) => c.toUpperCase()) : '' };
  }
  if (id === 'moneyOut') {
    const c = d.counts || {}, ok = (d.okRows || []).length, wait = (d.wait || []).length, hand = (d.hand || []).length;
    const open = Number(c.open || 0);
    if (!open && !ok && !wait && !hand) return { count: 0, ready: 0, line: '' };
    const bits = [];
    if (ok) bits.push(`${ok} ready to send`);
    if (wait) bits.push(`${wait} waiting for a payout to be marked paid`);
    if (hand) bits.push(`${hand} to check by hand`);
    const head = open ? `${n(open, 'money-out bank line is', 'money-out bank lines are')} not in the ledger (${R(c.openTotal)})` : `${n(ok + wait + hand, 'booking is', 'bookings are')} not made yet`;
    return { count: Math.max(open, ok + wait + hand), ready: ok, line: `${head}${bits.length ? `: ${bits.join(', ')}` : ': suggest what each one is'}.` };
  }
  if (id === 'usedLine') {
    const fix = (d.fix || []).length, hand = [...new Set((d.refuse || []).map((r) => r.bp))].length;
    const count = fix + hand;
    return { count, ready: fix, line: count ? `${fix ? `${n(fix, "member's credit history is", "members' credit histories are")} missing a "Used for" line (the credit stays the same)` : `${n(hand, "member's credit history does", "members' credit histories do")} not add up`}${fix ? byHand(hand) : ': check by hand'}.` : '' };
  }
  if (id === 'holdChain') {
    const k = (d.fix || []).reduce((t, f) => t + (f.changes || []).length, 0), hand = (d.refuse || []).length;
    const count = k + hand;
    return { count, ready: k, line: count ? `${k ? `${n(k, 'support hold is', 'support holds are')} wrong after a payment was restored` : `${n(hand, 'member', 'members')} with a restored payment to check`}${k ? byHand(hand) : ' by hand'}.` : '' };
  }
  return { count: 0, ready: 0, line: '' };
}

/**
 * 2.42.1: the money-out lines already in the ledger as one other money entry each (several bank lines an admin booked by hand as one),
 * in a line for All clear (pure): "Already in the ledger: M-0004 R11,000 (4 bank lines), M-0005 R3,000 (3 bank lines)", or ''.
 * groups: the Money out check's counts.inLedger ([{ no, amount, lines }]).
 */
export function inLedgerLine(groups) {
  const g = (Array.isArray(groups) ? groups : []).filter((x) => x && x.no && Number(x.lines) >= 2);
  if (!g.length) return '';
  const shown = g.slice(0, 10).map((x) => `${x.no} ${R(x.amount)} (${x.lines} bank lines)`);
  return `Already in the ledger: ${shown.join(', ')}${g.length > 10 ? ` and ${g.length - 10} more` : ''}`;
}

/**
 * The whole page (pure). dries: { [tool id]: dry run answer | { error } } (only for a super admin; {} otherwise). check: the last
 * nightly money check (stats/moneyCheck) or null. fixes: the fixes waiting (to-check or running). me: the admin's email.
 * Returns { tools: [{ id, group, title, fn, count, ready, line, waiting?, error?, needLines? }] (those with something to fix, an
 * error, or money out when the statement check is apart and no money-out line is saved yet),
 * clear: [titles with nothing to fix], clearNotes: [lines also shown under All clear (2.42.1: money out already in the ledger)], checks: [{ id, group, title, count, items }] (failed nightly checks), check: { at, passed,
 * failed } | null, waiting: [{ no, kind, group, label, summary, reason, askedBy, at, mine }] }.
 */
export function overview({ dries = {}, check = null, fixes = [], me = '' } = {}) {
  const tools = [], clear = [], clearNotes = [];
  const checks = ((check && check.checks) || []).filter((c) => c && c.status === 'fail')
    .map((c) => ({ id: c.id, group: CHECK_GROUP[c.id] || 'payments', title: c.title, count: Number(c.count || 0), items: (c.items || []).slice(0, MAX_CASES), ...(c.cases ? { cases: c.cases.slice(0, MAX_CASES) } : {}) }));
  const statementBad = checks.some((c) => c.id === 'statement');
  for (const [id, group, title, fn] of TOOLS) {
    if (!(id in dries)) continue;
    const d = dries[id] || {};
    if (d.error) { tools.push({ id, group, title, fn, count: 0, ready: 0, line: '', error: String(d.error).slice(0, 200) }); continue; }
    // 2.42.1: bank lines that together are one other money entry are clear: say which, whatever else Money out has.
    if (id === 'moneyOut') { const w = inLedgerLine((d.counts || {}).inLedger); if (w) clearNotes.push(w); }
    const t = toolLine(id, d);
    if (t.count || d.waiting) tools.push({ id, group, title, fn, ...t, bps: rowBps(d), ...(d.waiting ? { waiting: d.waiting } : {}) });
    // The statement check is apart and no money-out line is saved yet: nothing can be booked before they are.
    else if (id === 'moneyOut' && statementBad && !Number((d.counts || {}).lines || 0)) {
      tools.push({ id, group, title, fn, count: 0, ready: 0, needLines: true, line: 'No money-out bank lines are saved yet. Save them from the bank statement check (Money, Bank statement check, Save the money-out lines), then check here.' });
    } else clear.push(title);
  }
  const mineOf = (f) => String(f.askedByEmail || '').toLowerCase() === String(me || '').toLowerCase();
  const waiting = (fixes || []).filter((f) => f && WAITING_KINDS[f.kind] && (f.status === 'to-check' || f.status === 'running'))
    .map((f) => ({ no: f.no, kind: f.kind, group: WAITING_KINDS[f.kind], label: f.label || '', summary: f.summary || '', reason: f.reason || '', askedBy: f.askedBy || '', at: f.at || null, mine: mineOf(f), ...(f.lastTry && f.lastTry.error ? { lastTry: f.lastTry.error } : {}) }))
    .sort((a, b) => (a.no < b.no ? -1 : 1));
  return { tools, clear, clearNotes, checks, check: check ? { at: check.at || null, passed: check.passed || 0, failed: check.failed || 0, unchecked: check.unchecked || 0 } : null, waiting };
}

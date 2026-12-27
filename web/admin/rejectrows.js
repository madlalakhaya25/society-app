// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.91.1, reject several payments at once (To do > Payments to check, and the waiting copies in Possible doubles): which rows get a tick,
// what stops a tap, and what the page says afterwards. The server rejects each one as the single Reject does (adminrejectmany.js); the
// batches go as in Approvals (apbatch.js sendInBatches). Pure (no page access): the unit tests check it.

/** The most payments one tap sends (the server's BULK_MAX). */
export const BULK_MAX = 25;

/**
 * Payments to check that get a tick: those whose card has Reject (still waiting, and no other admin is checking it: todoitems.js payActions).
 * checking(x): another admin holds it now. -> [{ key, no, bp, amount, paidOn }]
 */
export function payTicks(list, { checking = () => false } = {}) {
  return (list || []).filter((x) => x && x.no && (x.status || 'to-check') === 'to-check' && !checking(x))
    .map((x) => ({ key: x.no, no: x.no, bp: x.bp || '', amount: Number(x.amount || 0), paidOn: x.paidOn || '' }));
}

/**
 * Possible doubles that get a tick: a pair where one payment waits and the other is confirmed, so the waiting one is the copy (its note is
 * "Same money as P-…", as on its own Reject there). A pair where both wait, and a waiting payment that is in two pairs, stay one by one:
 * which one is the copy is the admin's choice. -> [{ key, no, bp, amount, paidOn, pair }]
 * 2.91.1, the review of #356: never a pair that may be two real payments: each has its own bank line (the server's twoLines), Claude's
 * note says both are real, or the two are different members' payments. Those stay one by one on their cards.
 */
// 2.102.0: nor a slip that can be linked to the payment recorded from the bank (link): its button links it, and the member reads no rejection.
const mayBeBoth = (x) => !!x.twoLines || !!x.link || (x.robotNote && x.robotNote.verdict === 'both-real') || String(x.a.bp || '') !== String(x.b.bp || '');
export function doubleTicks(pairs, { checking = () => false } = {}) {
  const rows = [];
  for (const x of pairs || []) {
    const a = x && x.a, b = x && x.b;
    if (!a || !b || mayBeBoth(x)) continue;
    const wait = a.status === 'to-check' && b.status === 'confirmed' ? a : b.status === 'to-check' && a.status === 'confirmed' ? b : null;
    if (!wait || checking(wait)) continue;
    const other = wait === a ? b : a;
    rows.push({ key: wait.no, no: wait.no, bp: wait.bp || x.bp || '', amount: Number(wait.amount || 0), paidOn: wait.paidOn || '', pair: other.no });
  }
  const twice = new Set(rows.filter((r, i) => rows.findIndex((s) => s.no === r.no) !== i).map((r) => r.no));
  return rows.filter((r) => !twice.has(r.no));
}

/** Why a tap cannot be sent ('' when it can): nothing ticked, more than BULK_MAX, no reason for the member, a note that is too long or holds a number. */
export function tickProblem(keys, memberWhy, note = '') {
  const n = new Set(keys || []).size;
  if (!n) return 'Tick at least one payment.';
  if (n > BULK_MAX) return `At most ${BULK_MAX} at a time. Untick ${n - BULK_MAX} and tap again for the rest.`;
  if (!memberWhy) return 'Choose the reason the member reads.';
  const words = String(note || '').replace(/\s+/g, ' ').trim();
  if (words.length > 120) return 'Keep the note to 120 letters.';
  if (/\d{9,}/.test(words.replace(/[\s-]/g, ''))) return 'The note may not hold a cellphone, ID or account number (9 or more digits).';
  return '';
}

/**
 * What the page says when it is over. out: sendInBatches' answer. waitingNow: the P numbers still waiting once To do was read again, or
 * null when it was not read. After a call that failed (no answer), the rows of that batch that no longer wait were rejected all the same,
 * so the count is the true one, never "0 rejected" when some were. Returns { text, good, bad: ['P-…: why'] }.
 */
export function rejectSummary(out, waitingNow = null) {
  const res = (out && out.results) || [], s = out && out.stopped;
  const bad = res.filter((r) => r && !r.ok).map((r) => `${r.key}: ${String(r.error || 'not rejected').split(/(?<=\.)\s/)[0]}`);
  let good = res.filter((r) => r && r.ok).length;
  const n = (out && out.n) || 0;
  if (!s) return { text: `${good} of ${n} rejected.${bad.length ? ` Not rejected: ${bad.length}.` : ''}`, good, bad };
  if (!waitingNow) return { text: `${good} of ${n} rejected, and maybe more: the answer did not reach the page. Open Payments to check again to see which still wait.`, good, bad };
  const still = new Set(waitingNow);
  const doneThere = (s.keys || []).filter((k) => !still.has(k)).length, left = (s.left || []).filter((k) => still.has(k)).length;
  good += doneThere;
  return { text: left ? `${good} of ${n} rejected before it stopped (${s.error}); ${left} still wait. Tick them again and tap to send the rest.` : `${good} of ${n} rejected. The answer did not reach the page, but every one was done.`, good, bad };
}

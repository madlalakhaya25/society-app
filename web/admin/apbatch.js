// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.88.2, Approvals (the owner's first use, 25 Dec 2026): "Tick all" and "Accept all 82" were refused ("At most 25 at a time"), and he
// had to accept in small batches by hand. The server's limits stay (approvals.js bulkBlock: 25 accepted or turned down in one call;
// Confirm at most 10 that change money and 25 in all). The page now splits what is ticked into batches of those limits and sends them
// one after another, saying how far it is ("Accepting 26–50 of 82…"). A batch that is refused or does not reach the server stops the
// run: the page says what was done and that the rest can be sent again. Rows the server turned down one by one do not stop it.
// Pure (no page access): the unit tests check it.

/** The limits the server sends with the inbox (adminApprovals limits), or the same numbers when they are missing. */
const lims = (l = {}) => ({ step: Number(l.step) > 0 ? Number(l.step) : 25, money: Number(l.money) > 0 ? Number(l.money) : 10, records: Number(l.records) > 0 ? Number(l.records) : 25 });

/**
 * The keys to send, in batches the server accepts: [[key, ...], ...]. rows: [{ key, changes: 'money' | 'records' | 'notes' }], in the
 * order they show. Accept and turn down: at most limits.step a batch. Confirm: at most limits.money that change money and at most
 * limits.records in all. A key ticked twice is sent once.
 */
export function batchesOf(step, rows, limits) {
  const l = lims(limits), out = [], seen = new Set();
  let cur = [], money = 0;
  for (const r of rows || []) {
    if (!r || !r.key || seen.has(r.key)) continue;
    seen.add(r.key);
    const m = step === 'confirm' && r.changes === 'money' ? 1 : 0;
    const full = step === 'confirm' ? cur.length >= l.records || money + m > l.money : cur.length >= l.step;
    if (full && cur.length) { out.push(cur); cur = []; money = 0; }
    cur.push(r.key); money += m;
  }
  if (cur.length) out.push(cur);
  return out;
}

const ING = { accept: 'Accepting', confirm: 'Confirming', reject: 'Turning down' };
const ED = { accept: 'accepted', confirm: 'confirmed', reject: 'turned down' };
/** "Accepting 26–50 of 82…" (one batch only: "Accepting 7…"). */
export function busyText(step, from, to, n) {
  return n <= to - from + 1 ? `${ING[step] || 'Sending'} ${n}…` : `${ING[step] || 'Sending'} ${from}–${to} of ${n}…`;
}

/**
 * Sends the batches one after another. send(keys) -> the server's answer ({ results }), or throws. onBatch({ from, to, n, results })
 * after each answer (the page marks those rows). Stops at the first batch that throws (no signal, or the server refused the batch).
 * Returns { results: every row's answer so far, sent: rows answered, n, stopped: { from, to, error } or null }.
 */
export async function sendInBatches(step, rows, limits, send, onBatch = () => {}, onStart = () => {}) {
  const batches = batchesOf(step, rows, limits), n = batches.reduce((t, b) => t + b.length, 0);
  const results = [];
  let from = 1;
  for (const keys of batches) {
    const to = from + keys.length - 1;
    onStart({ from, to, n, text: busyText(step, from, to, n) });
    let r;
    try { r = await send(keys, busyText(step, from, to, n)); } catch (e) {
      return { results, sent: results.length, n, stopped: { from, to, error: String((e && e.message) || e || 'Could not reach the system.') } };
    }
    const got = (r && r.results) || [];
    results.push(...got);
    onBatch({ from, to, n, results: got });
    from = to + 1;
  }
  return { results, sent: results.length, n, stopped: null };
}

/**
 * What the page says when it is over: "82 of 82 accepted", or "50 of 82 accepted. Stopped at 51–75: … Nothing after that was sent: tick
 * them again and tap to send the rest."
 */
export function summaryText(step, out) {
  const good = (out.results || []).filter((x) => x && x.ok).length;
  const head = `${good} of ${out.n} ${ED[step] || 'done'}`;
  if (!out.stopped) return head;
  return `${head}. Stopped at ${out.stopped.from}–${out.stopped.to}: ${out.stopped.error} Nothing after that was sent: tick them again and tap to send the rest.`;
}

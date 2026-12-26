// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.88.2, Approvals (the owner's first use, 25 Dec 2026): "Tick all" and "Accept all 82" were refused ("At most 25 at a time"), and he
// had to accept in small batches by hand. The server's limits stay (approvals.js bulkBlock: 25 accepted or turned down in one call;
// Confirm at most 10 that change money and 25 in all). The page now splits what is ticked into batches of those limits and sends them
// one after another, saying how far it is ("Accepting 26–50 of 82…"). A batch that is refused or does not reach the server stops the
// run: the page says what was done and that the rest can be sent again. Rows the server turned down one by one do not stop it.
// 2.88.3 ("0 of 82 accepted", 25 Dec 2026: the server ran out of CPU after saving 23 of the first 25, and the page said none were done):
// the server now stops by itself before its time runs out and answers with the rows it did not reach (stoppedForTime, remaining); they
// go first in the next call, so one tap still sends every row. Claude's proposals go 10 at a time (each is checked against every bank
// record again), so the page says how far it is more often. When a call fails all the same (no signal, or the server stopped), the page
// reads the inbox again and says what really happened (afterStopText): "23 of 82 accepted before the server stopped; 59 left".
// 2.88.9: Take back my accept (step 'unaccept') goes in batches of 25, as Accept and Turn down; it reads no bank record, so Claude's
// proposals are not held to 10 a batch for it.
// 2.93.3: Claude's "seen in the bank" marks (keys 'seen:P-…') are ticked and sent with the inbox's rows, but decided by their own call
// (nightcheck.js seenMany), so a batch never holds both kinds. Their limits are the server's (money.js SEEN_MANY).
// Pure (no page access): the unit tests check it.

/** The limits the server sends with the inbox (adminApprovals limits), or the same numbers when they are missing. */
const lims = (l = {}) => ({ step: Number(l.step) > 0 ? Number(l.step) : 25, money: Number(l.money) > 0 ? Number(l.money) : 10, records: Number(l.records) > 0 ? Number(l.records) : 25,
  heavy: Number(l.heavy) > 0 ? Number(l.heavy) : HEAVY });
/** 2.88.3: a batch with any of Claude's proposals in it holds at most this many (each one reads every bank record to be checked again). */
export const HEAVY = 10;
/** 2.93.3: is this the key of one of Claude's seen marks? And the most of them in one call. */
export const isMark = (key) => /^seen:/.test(String(key || ''));
export const SEEN_MANY = Object.freeze({ accept: 25, confirm: 10 });
const isHeavy = (r, step = '') => !!r && r.group === 'prop' && step !== 'unaccept';

/**
 * The keys to send, in batches the server accepts: [[key, ...], ...]. rows: [{ key, changes: 'money' | 'records' | 'notes' }], in the
 * order they show. Accept and turn down: at most limits.step a batch. Confirm: at most limits.money that change money and at most
 * limits.records in all. A key ticked twice is sent once. 2.93.3: seen marks are never in a batch with other rows (SEEN_MANY a batch).
 */
export function batchesOf(step, rows, limits) {
  const l = lims(limits), out = [], seen = new Set();
  let cur = [], money = 0, heavy = false, marks = false;
  for (const r of rows || []) {
    if (!r || !r.key || seen.has(r.key)) continue;
    seen.add(r.key);
    const mk = isMark(r.key), m = step === 'confirm' && r.changes === 'money' ? 1 : 0, h = heavy || isHeavy(r, step);
    const most = mk ? SEEN_MANY[step] || 1 : Math.min(step === 'confirm' ? l.records : l.step, h ? l.heavy : Infinity);
    const full = mk !== marks || cur.length >= most || (step === 'confirm' && money + m > l.money);
    if (full && cur.length) { out.push(cur); cur = []; money = 0; heavy = false; }
    cur.push(r.key); marks = mk; money += m; heavy = heavy || isHeavy(r, step);
  }
  if (cur.length) out.push(cur);
  return out;
}

const ING = { accept: 'Accepting', confirm: 'Confirming', reject: 'Turning down', unaccept: 'Taking back' };
const ED = { accept: 'accepted', confirm: 'confirmed', reject: 'turned down', unaccept: 'taken back' };
/** "Accepting 26–50 of 82…" (one batch only: "Accepting 7…"). */
export function busyText(step, from, to, n) {
  return n <= to - from + 1 ? `${ING[step] || 'Sending'} ${n}…` : `${ING[step] || 'Sending'} ${from}–${to} of ${n}…`;
}

/**
 * Sends the batches one after another. send(keys) -> the server's answer ({ results, stoppedForTime?, remaining? }), or throws.
 * onBatch({ from, to, n, results }) after each answer (the page marks those rows). 2.88.3: rows the server did not reach (it stopped
 * for time) go first in the next batch. Stops at the first batch that throws (no signal, the server stopped, or it refused the batch),
 * and when the server answered none of a batch (so a run always ends). Returns { results: every row's answer so far, sent: rows
 * answered, n, stopped: { from, to, error, keys (that batch), left (every key not answered), network, status } or null }.
 */
export async function sendInBatches(step, rows, limits, send, onBatch = () => {}, onStart = () => {}) {
  let queue = [], seen = new Set();
  for (const r of rows || []) if (r && r.key && !seen.has(r.key)) { seen.add(r.key); queue.push(r); }
  const n = queue.length, results = [];
  const stop = (from, to, keys, error, e) => ({ results, sent: results.length, n,
    stopped: { from, to, error, keys, left: queue.map((r) => r.key), network: !!(e && e.network), status: Number((e && e.status) || 0) } });
  while (queue.length) {
    const keys = batchesOf(step, queue, limits)[0], from = results.length + 1, to = from + keys.length - 1;
    onStart({ from, to, n, text: busyText(step, from, to, n) });
    let r;
    try { r = await send(keys, busyText(step, from, to, n)); } catch (e) {
      return stop(from, to, keys, String((e && e.message) || e || 'We could not reach the system.'), e);
    }
    const got = ((r && r.results) || []).filter((x) => x && keys.includes(x.key));
    if (!got.length) return stop(from, to, keys, 'The server did not get to any of them.', null);
    results.push(...got);
    onBatch({ from, to: from + got.length - 1, n, results: got });
    // Whatever the server did not answer (it stopped for time: remaining) goes first next time; the rest keep their order.
    const answered = new Set(got.map((x) => x.key));
    queue = queue.filter((q) => !answered.has(q.key));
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

/**
 * 2.88.3: has this row's step been done, by the inbox as read again (rowsNow: the server's rows)? A row no longer in the inbox is done
 * (it waits for nobody now); a row still there is done when its next step is no longer this one (accepted: it waits for a second admin).
 */
export function doneNow(step, row) {
  if (!row) return true;
  if (step === 'accept') return row.next !== 'accept' || ['yours', 'waiting', 'confirm'].includes(row.state);
  if (step === 'confirm') return row.next !== 'confirm';
  if (step === 'unaccept') return row.next === 'accept'; // 2.88.9: back to proposed
  return false; // turned down: the row is gone
}

/**
 * 2.88.3: after a run that stopped because a call failed (no answer: the server stopped, or no signal), the page reads the inbox again
 * and says what really happened, never "0 of 82" when rows were saved: "23 of 82 accepted before the server stopped; 59 left. Tick them
 * again and tap to send the rest." rowsNow: the inbox's rows as read again. A batch the server refused with a reason (it answered)
 * keeps summaryText. Returns { text, done: keys done in the failed batch, left: keys still to do }.
 */
export function afterStopText(step, out, rowsNow) {
  const s = out && out.stopped;
  if (!s) return { text: summaryText(step, out), done: [], left: [] };
  if (!rowsNow && (s.network || s.status)) {
    const good = (out.results || []).filter((x) => x && (x.ok || x.already)).length;
    return { text: `${good} of ${out.n} ${ED[step] || 'done'}, and maybe more: the answer did not reach the page. Open Approvals again to see which were done.`, done: [], left: s.left || [] };
  }
  const byKey = new Map((rowsNow || []).map((r) => [r.key, r]));
  const good = (out.results || []).filter((x) => x && (x.ok || x.already)).length;
  const done = (s.keys || []).filter((k) => doneNow(step, byKey.get(k)));
  const left = (s.left || []).filter((k) => !done.includes(k));
  if (!s.network && !s.status) return { text: summaryText(step, out), done, left };
  const how = s.status >= 500 ? 'before the server stopped' : 'before the connection was lost';
  const total = good + done.length, word = ED[step] || 'done';
  const text = left.length ? `${total} of ${out.n} ${word} ${how}; ${left.length} left. Tick them again and tap to send the rest.`
    : `${total} of ${out.n} ${word}. The answer did not reach the page, but every one was done.`;
  return { text, done, left };
}

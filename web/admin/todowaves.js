// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.78.0: To do opens in two waves. The first asks what the admin sees first (what waits, the money check, a waiting change) and it is
// shown at once; the second asks the rest (possible doubles, reminders, who still owes) and is added when it comes. Before, everything
// was asked together and nothing was shown until the last answer. Pure rules, no page access: the unit tests check them.

/** Server calls that only read. Any other call may change what To do shows, so an answer from before it is never used again. */
const READS = new Set(['adminDoubles', 'adminTodoExtras', 'adminAlerts', 'adminDuplicates', 'adminTodoMore', 'adminMoneyCheck', 'adminRoster', 'adminPayHistory', 'adminFileLink',
  'adminPayoutHeld', 'adminPayoutBanked', 'adminLine', 'adminMoneyFigures', 'adminAdvanceFigures', 'adminDeposits', 'adminSeenPending', 'adminClaudeFlags', 'adminWaitingMoney', 'adminReversePreview']); // 2.84.2: Claude's flags (a read)
// 2.85.2: adminProposals is a read when it only asks what waits (op 'waiting', To do's line); the page's own list may put right a stopped confirm.
export const onlyReads = (name, data) => READS.has(name) || (name === 'adminProposals' && !!data && data.op === 'waiting');

/** The 60-second poll uses an answer up to 5 minutes old (2.63.1); opening a list straight after To do, up to 1 minute. */
export const DBL_POLL_MS = 5 * 60e3, DBL_OPEN_MS = 60e3;
/**
 * Where the possible doubles (the heaviest read) come from: 'kept' the answer we have, 'wait' the one on its way, or 'ask'. After this
 * admin changed anything (changes went up), only the poll may still use the old answer, as before. Confirming is never affected: the
 * server checks the pairs again itself. kept: { at, changes }, coming: { changes }.
 */
export function doublesFrom({ poll = false, kept = null, coming = null, changes = 0, now = Date.now() }) {
  if (kept && poll && now - kept.at < DBL_POLL_MS) return 'kept';
  if (kept && kept.changes === changes && now - kept.at < DBL_OPEN_MS) return 'kept';
  return coming && coming.changes === changes ? 'wait' : 'ask';
}

/** What else a list needs after its rows: how many people each list will have (family changes), or the money of the families. */
export const needsOf = (tab) => ({ brief: tab === 'approvals', money: tab === 'requests' || tab === 'topay' });

/**
 * Runs the waves. first, second: arrays of functions asked together; last: one more, only after the second (the two heaviest reads are
 * never asked at the same moment, 2.63.1). paint(waiting) is called after the first wave and at the end, only while latest() is true
 * (To do was not opened again meanwhile). failed(e): the first wave could not be read; the rest is still asked, as before.
 */
export async function inWaves({ first, second, last, paint, latest = () => true, failed = () => {}, shown = () => {} }) {
  try { await Promise.all(first.map((f) => f())); } catch (e) { failed(e); } finally { shown(); }
  if (latest()) paint(true);
  await Promise.all(second.map((f) => Promise.resolve().then(f).catch(() => null)));
  await Promise.resolve().then(last).catch(() => null);
  if (latest()) paint(false);
}

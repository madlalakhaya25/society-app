// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.122.1: the admin pages' calls to the server take turns. One screen could send ten calls at once, and several of them read whole
// collections: on 29 Dec 2026 the small database could not answer them together in its 8 seconds. Now only a few reads are on their way at
// the same moment (backend.js call asks here, set in shell.js). The member site does not use this.
//   A call that may save anything, and any call not named in PLAIN, goes at once, always: never kept waiting, joined, dropped or repeated.
//   It counts as on its way, so the reads give way to it.
//   A plain read waits for a place. The page that is open now goes first, then the light reads before the heavy ones, then the oldest.
//   The same read asked twice at the same moment is sent once, unless a call that may save was sent or answered in between.
// Pure rules, no page access: the unit tests check them.

/** At most this many calls on their way before a read waits; and of them, heavy ones of one page. */
export const MOST = 4, HEAVY_MOST = 2;
/** A call without an answer gives its place back after this long, so a bad connection never holds up the rest (the call itself goes on). */
export const HOLD_MS = 10000;

const any = () => true;
/** The calls that only read and save nothing at all on the server, each with when that is so (a unit test runs them and counts the saves). */
export const PLAIN = { read: any, adminDoubles: any, adminPayers: (d) => !d.op, adminPayoutBanked: any, adminPayoutHeld: any, adminAdvanceFigures: any, adminDeposits: any,
  adminLedger: any, adminTopUps: any, adminClaudeFlags: any, adminFixMoney: any, adminWaitingMoney: any, adminLine: any, adminMoneyCheck: (d) => !d.run,
  adminCreditHistory: (d) => d.dryRun === true };
export const plainRead = (fn, data) => Object.hasOwn(PLAIN, fn) && PLAIN[fn](data || {});
/** The calls that read whole collections. Some keep a small note of what they worked out (the flags, the two sides, the count), so they are not in PLAIN. */
export const HEAVY = new Set(['adminDoubles', 'adminPayers', 'adminPayoutBanked', 'adminAdvanceFigures', 'adminLedger', 'adminTopUps', 'adminFixMoney', 'adminCreditHistory',
  'adminTodoExtras', 'adminFlags', 'adminBankSides', 'adminBankGap', 'adminApprovals', 'adminThisWeek']);

/**
 * gate(fn, data, go, who): go() sends the call and gives its answer; who: the sign-in it is sent with (another sign-in never shares an
 * answer). page(): a number that changes when another page is opened. after, stop: the clock (the tests give their own).
 */
export function callGate({ page = () => 0, after = (f, ms) => setTimeout(f, ms), stop = (t) => clearTimeout(t) } = {}) {
  const going = new Set(), waiting = [], same = new Map();
  let n = 0;
  const fits = (x) => going.size < MOST && !(x.heavy && [...going].filter((g) => g.heavy && g.page === x.page).length >= HEAVY_MOST);
  const next = () => {
    const now = page();
    waiting.sort((a, b) => (b.page === now) - (a.page === now) || a.heavy - b.heavy || a.n - b.n);
    for (let i = 0; i < waiting.length && going.size < MOST;) { if (fits(waiting[i])) send(waiting.splice(i, 1)[0]); else i++; }
  };
  const send = (x) => {
    going.add(x);
    const free = () => { stop(t); if (going.delete(x)) next(); }, t = after(free, HOLD_MS);
    x.go().then((r) => { free(); x.ok(r); }, (e) => { free(); x.no(e); });
  };
  return function gate(fn, data, go, who = '') {
    const x = { n: n++, page: page(), heavy: HEAVY.has(fn), go };
    const p = new Promise((ok, no) => { x.ok = ok; x.no = no; });
    if (!plainRead(fn, data)) {
      // It may save: no read asked from now on, or after its answer, may use the answer of a read that was asked before.
      same.clear(); send(x);
      return p.finally(() => same.clear());
    }
    const key = JSON.stringify([fn, data || {}, who]), had = same.get(key);
    if (had) { had.x.page = page(); next(); return had.p; } // asked again by the page that is open now: it goes with that page's calls
    same.set(key, { x, p });
    const gone = () => { if ((same.get(key) || {}).p === p) same.delete(key); };
    p.then(gone, gone);
    waiting.push(x); next();
    return p;
  };
}

// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.88.3, "Bulk accept no longer runs out of time" (25 Dec 2026, 18:19 UTC). The owner tapped "Accept all" on 82 of Claude's "set the
// method" proposals; the first batch of 25 went to adminApprovalsDecide, the platform stopped the call ("CPU Time exceeded", HTTP 546)
// after 23 rows were saved, and the page said "0 of 82 accepted". Supabase Edge Functions may use at most 2 s of CPU for one request
// (CPU_LIMIT_MS); the wall time allowed is much longer (150 s), but a phone should not wait that long for one answer either.
// A call that does many rows one by one now asks this budget after each row whether one more row fits, and stops well before either
// limit: it answers with what it did and the keys it did not reach, and the page sends those in its next call. At least one row is
// always done, so a run always moves on.
// CPU: the runtime's own count (process.cpuUsage, in Deno and Node) when it has one, never more than the time that passed (one request
// runs on one thread; the count is the whole process's, so it can only be too high, which stops early: safe). Without it, the time that
// passed is used: CPU can never be more than that, so the guess is too high, never too low.

/** The platform's limit: 2 s of CPU for one request (Supabase Edge Functions), then "CPU Time exceeded" (HTTP 546). */
export const CPU_LIMIT_MS = 2000;
/** Stop at about 55% of it: what is done after the rows (the log line, the refusals kept) and the next row's cost must still fit. */
export const CPU_BUDGET_MS = 1100;
/** At most this much time for one call's rows, whatever the CPU: an admin on a phone sees progress, and a call never comes near 150 s. */
export const WALL_BUDGET_MS = 20000;

/** The CPU this process has used so far in ms, or null when the runtime cannot tell. */
export function cpuNow() {
  try {
    const p = globalThis.process;
    if (p && typeof p.cpuUsage === 'function') { const u = p.cpuUsage(); return (Number(u.user) + Number(u.system)) / 1000; }
  } catch { /* no CPU count here */ }
  return null;
}
const wallNow = () => (globalThis.performance && typeof performance.now === 'function' ? performance.now() : Date.now());

/**
 * A budget for one call, started now. clock: { wall(), cpu() } (the tests give their own). After each row, row() records what it cost;
 * more() says whether one more row (as costly as the costliest so far) still fits in both budgets. spent() -> { cpu, wall } in ms.
 */
export function timeBudget({ wall = wallNow, cpu = cpuNow, cpuMs = CPU_BUDGET_MS, wallMs = WALL_BUDGET_MS } = {}) {
  const w0 = wall(), c0 = cpu();
  let lastW = w0, lastC = c0, rowW = 0, rowC = 0, rows = 0;
  const used = (w, c) => {
    const tw = w - w0;
    // The CPU estimate: the runtime's count since the start, never more than the time passed; no count: the time passed.
    const tc = c0 == null || c == null ? tw : Math.min(c - c0, tw);
    return { wall: Math.max(0, tw), cpu: Math.max(0, tc) };
  };
  return {
    row() {
      const w = wall(), c = cpu();
      const dw = w - lastW, dc = lastC == null || c == null ? dw : Math.min(c - lastC, dw);
      rowW = Math.max(rowW, dw); rowC = Math.max(rowC, dc);
      lastW = w; lastC = c; rows++;
    },
    spent() { return used(wall(), cpu()); },
    /** True while one more row fits. Before any row was done: always true (a call always does at least one). */
    more() {
      if (!rows) return true;
      const s = used(wall(), cpu());
      return s.cpu + rowC < cpuMs && s.wall + rowW < wallMs;
    },
  };
}

// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.72.0, cash batches (auto-linking, option 4; the owner said "build it" on 24 Dec 2026). Cash handed to an admin has no bank line of
// its own: the admin pays it in later, often for several members at once, as one cash deposit with no reference. So the app could
// never tell which payments a cash deposit holds. Now the admin who banks the cash makes a batch first: they tick the cash payments
// they are paying in, and the app gives a short code (CB-1001) and the total. The admin types the code as the deposit's reference.
// When a statement line shows the code:
//   the code and exactly the total, every payment confirmed   the app ties the line to all the batch's payments (certain)
//   the code, a payment still waiting for a check              waits: tied once they are confirmed (the night run tries again)
//   the code, another amount                                   not tied: the batch card says so, an admin checks it
//   no code, exactly the total, at most 3 days from the batch's day, the only such line for the only such batch, and the line names
//   no BP number                                               likely: one admin asks, a different full admin approves (tieBatch)
// The codes start at 1001 and never with a 0, so a code is never read as a BP number ("0042" is). Pure functions only: a tie is a
// note that a bank line holds these payments' money; it never moves money.
import { refBps, last4Of } from './payers.js';
import { isCash } from './banked.js';
import { inGroup } from './banklines.js';

const c = (v) => Math.round(Number(v || 0) * 100);
const DAY = 864e5;
const apart = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) / DAY;
/** The first code is CB-1001 (the counter starts here). */
export const FIRST = 1000;
/** No code is a BP number: never a 0 first, at least 4 digits. */
export const CODE = /^CB-[1-9]\d{3,5}$/;
/** A batch may be this many days from its bank line (total only). */
export const BATCH_DAYS = 3;
/** The most payments in one batch. */
export const MAX_BATCH = 60;
/** The code for counter n ("CB-1001"). */
export const codeOf = (n) => `CB-${Number(n)}`;
/** The batch codes in a bank line's words ("CB1001", "cb 1001", "CB-1001"), each once. */
export function codesIn(desc) {
  const out = [];
  for (const m of String(desc || '').matchAll(/(?:^|[^a-z0-9])c\s?b[\s\-.:#]*([1-9]\d{3,5})(?![0-9])/gi)) { const k = codeOf(m[1]); if (!out.includes(k)) out.push(k); }
  return out;
}

/** A payment that can go in a batch: cash handed to an admin, confirmed or waiting for a check. */
export const batchable = (p) => !!p && isCash(p) && ['confirmed', 'to-check'].includes(p.status);

/**
 * The payments ticked for a batch, checked (pure): { nos, total (cents) } or { error }. pays: Map(no => payment); taken: Map(no => the
 * other live batch it is in); lineNos: payments that already have a bank line; mine: the batch being edited (its own payments are fine).
 */
export function cleanPick(list, { pays = new Map(), taken = new Map(), lineNos = new Set(), mine = '' } = {}) {
  const nos = [...new Set((Array.isArray(list) ? list : []).map(String))];
  if (!nos.length || nos.length > MAX_BATCH) return { error: `Tick 1 to ${MAX_BATCH} cash payments.` };
  if (!nos.every((n) => /^P-\d{4,6}$/.test(n))) return { error: 'Unknown payment.' };
  for (const n of nos) {
    const p = pays.get(n);
    if (!p) return { error: `${n} was not found among the cash handed to an admin.` };
    if (!batchable(p)) return { error: `${n} is not cash handed to an admin that is confirmed or waiting for a check.` };
    if (p.joinGroup) return { error: inGroup(p, 'put it in a batch') }; // 2.101.0
    if (lineNos.has(n)) return { error: `${n} already has a bank line.` };
    if (taken.has(n) && taken.get(n) !== mine) return { error: `${n} is already in ${taken.get(n)}.` };
  }
  return { nos: nos.sort(), total: nos.reduce((t, n) => t + c(pays.get(n).amount), 0) };
}

/**
 * Which bank lines are which batches (pure).
 *   lines:   free money-in lines (no tie, no note, not recorded) [{ key, d, desc, in }]
 *   batches: live batches not tied yet [{ no, payNos, total (cents), day }]
 *   status:  Map(payment no => status)
 * Returns { certain: [tie], likely: [tie], waiting: [{ no, key, nos }], issues: [{ no, key?, why }] }, each tie { no, key, payNos,
 * bank, app (cents), days, rule ('code' or 'total'), why }. A line and a batch are in one answer at most.
 */
export function batchMatch({ lines = [], batches = [], status = new Map() } = {}) {
  const ins = lines.filter((l) => l && l.key && c(l.in) > 0);
  const live = batches.filter((b) => b && CODE.test(b.no) && (b.payNos || []).length);
  const out = { certain: [], likely: [], waiting: [], issues: [] }, used = new Set(), done = new Set();
  const tie = (b, l, rule, why) => ({ no: b.no, key: l.key, payNos: b.payNos.slice(), bank: c(l.in), app: b.total, days: Math.round(apart(l.d, b.day || l.d)), rule, why });
  // The code in the reference.
  for (const b of live) {
    const withCode = ins.filter((l) => codesIn(l.desc).includes(b.no));
    if (!withCode.length) continue;
    done.add(b.no);
    if (withCode.length > 1) { out.issues.push({ no: b.no, why: `${withCode.length} bank lines show ${b.no}: tie the right one by hand` }); continue; }
    const l = withCode[0];
    used.add(l.key);
    if (codesIn(l.desc).length > 1) { out.issues.push({ no: b.no, key: l.key, why: 'The bank line shows more than one batch code' }); continue; }
    if (c(l.in) !== b.total) { out.issues.push({ no: b.no, key: l.key, why: `The bank line with ${b.no} is R${(c(l.in) / 100).toFixed(2)}, the batch is R${(b.total / 100).toFixed(2)}: check the batch` }); continue; }
    const wait = b.payNos.filter((n) => status.get(n) !== 'confirmed');
    if (wait.length) { out.waiting.push({ no: b.no, key: l.key, nos: wait }); continue; }
    out.certain.push(tie(b, l, 'code', `The code ${b.no} is in the reference and the amount is the batch total`));
  }
  // No code: exactly the total, near the batch's day, a line that names no BP number and no code; the only pair both ways.
  const free = ins.filter((l) => !used.has(l.key) && !codesIn(l.desc).length && !refBps(l.desc, last4Of(l.desc)).length);
  const open = live.filter((b) => !done.has(b.no));
  const fits = (b, l) => c(l.in) === b.total && apart(l.d, b.day) <= BATCH_DAYS;
  for (const b of open) {
    const ls = free.filter((l) => fits(b, l));
    if (ls.length !== 1) { if (ls.length > 1) out.issues.push({ no: b.no, why: `${ls.length} bank lines are exactly the batch total: tie the right one by hand` }); continue; }
    const l = ls[0];
    if (open.filter((x) => fits(x, l)).length !== 1) continue;
    if (b.payNos.some((n) => status.get(n) !== 'confirmed')) { out.waiting.push({ no: b.no, key: l.key, nos: b.payNos.filter((n) => status.get(n) !== 'confirmed') }); continue; }
    out.likely.push(tie(b, l, 'total', `No code, but the line is exactly the batch total, ${Math.round(apart(l.d, b.day))} ${Math.round(apart(l.d, b.day)) === 1 ? 'day' : 'days'} from the batch`));
  }
  return out;
}

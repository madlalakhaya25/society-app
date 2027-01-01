// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.41.0, money out from the bank statement, booked in the ledger (the rules are in moneyout.js). In Fix the money > Money out.
//   adminSaveOutLines     full admins (from the statement PDF) and Claude (the robot): save the money-out lines of a saved statement
//                         (bankOut/{key}); a line already saved is never changed.
//   adminBookOutSuggest   Claude, or a super admin: suggest bookings (outBookings/{id}, open). Suggestions only: an id already there
//                         (in any status) is never overwritten (but see 2.125.1), and the robot can never check, drop, ask or approve.
//   adminBookOutDrop      a full admin (a person): drop an open booking, with why.
//   adminBookOut          super admins: check every open booking again now (dryRun) or ask for the OK ones with one reason: one F-…
//                         fix of kind bookOut for a different full admin (fixes.js, TWO_ADMIN_FIXES).
// Approved: the plan is worked out again; when its OK bookings are not exactly the ones asked, nothing changes. The approver must not
// be the admin who suggested any of them. Then each booking is made in its own transaction (checked once more): one ledger entry, the
// line's part marked booked, the booking done, and one log line; one summary line at the end. Payments, members and payouts never
// change: only the ledger (an entry added) and the saved bank lines (marked booked).
// 2.42.1: a line that is part of other money already in the ledger (moneyout.js inLedger: several lines that add up to one entry booked
// by hand) is refused when it is suggested, by a person or by Claude, and never booked (rowCheck: gone), with the entry's number.
// 2.93.0 (fewer money tools, the owner, 26 Dec 2026): the one path for any line of a saved statement that is no member's money, so also
// money IN with no member (bank interest; kind moneyIn, moneyin.js and adminmoneyin.js), which only Claude's bookBankLine booked before.
// The same steps and the same two admins; made, it is other money in with its line, as bookBankLine made it.
// 2.125.1: a money-in line Claude may not suggest (moneyin.robotStop: over R100, or not the bank's interest wording) is refused when it is
// suggested, and a super admin's own suggestion takes over one Claude left open before (it could never be booked). Nothing else is written over.
import { ownBps } from './alone.js'; // 2.89.1: also a BP number they took off themselves
import * as rules from './rules.js';
import * as ledger from './ledger.js';
import { onCall, fail, db, HttpsError } from './core.js';
import { asAdmin, log } from './adminauth.js';
import { asSuper, reasonOf } from './adminsuper.js';
import { askFix, registerFix, waitingFix, FIX_DAYS } from './fixes.js';
import * as mo from './moneyout.js';
import { cleanIn, robotStop, KIND as IN_KIND } from './moneyin.js'; // 2.93.0
import { isIn, planIn, makeIn, inHintsFor } from './adminmoneyin.js'; // 2.93.0

import { rand } from './fmt.js'; // amounts as on every page ("R1,500", "R75.50")
const KEY = 'all';
const S = (sid) => `societies/${sid}`;
const col = (sid, c) => db().collection(`${S(sid)}/${c}`);
const lineRef = (sid, key) => db().doc(`${S(sid)}/bankOut/${key}`);
const rowRef = (sid, id) => db().doc(`${S(sid)}/outBookings/${id}`);
const R = (n) => rand(ledger.cents(n)); // 2.58.0: as on every page
const ROW_ID = /^(cost|chg-20\d\d-\d\d|fee-C-\d{4,6}(-p\d)?|in)-[0-9a-f]{8}$/; // 2.93.0: in- (money in with no member)

/**
 * Other money, and credit given back to members who left (moneyout.refundsOf): the money out already in the ledger. 2.58.0: other
 * money as it is after a correction in Bank vs app (the amount now, and the bank line it was matched to; one taken back in full is gone).
 * read (2.122.1): ledger.wholeKept for Fix the money's lines only.
 */
export async function otherOut(sid, read = ledger.wholeNow) { // 2.91.1: also read by adminotherundo.js (the bank lines an undo would leave unexplained)
  const [others, refunds, fixes] = await Promise.all([ledger.rowsOf(read(sid, 'others', 'no', 'other money')), ledger.allData(col(sid, 'ledger').where('kind', '==', 'refund'), 'id', 'refunds'),
    ledger.allData(col(sid, 'ledger').where('kind', '==', 'otherFix'), 'id', 'other money corrections')]);
  return mo.othersAfterFixes(others, ledger.otherFixes(fixes)).concat(mo.refundsOf(refunds));
}

/** The saved statements (from, to): a line must be inside one of them. */
async function statements(sid) {
  return (((await db().doc(`${S(sid)}/stats/statements`).get()).data() || {}).list || []).filter((s) => s && s.from && s.to);
}

/**
 * Full admins and Claude: save the money-out lines of a statement (a note of what the bank shows; nothing about the money changes).
 * lines: up to 300 of { d, in, out, fee, bal, desc, key? } (reconcile.js parseStatement's lines with money out or a fee). Each line
 * must be inside a statement already saved (Save this check). A line already saved (by anyone) is left as it is. Returns { saved,
 * skipped, refused: [{ i, why }] }.
 */
export const adminSaveOutLines = onCall(async (req) => {
  const { sid, lines } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true, robot: true });
  const list = Array.isArray(lines) ? lines : [];
  if (!list.length || list.length > mo.MAX_LINES) fail(`Send 1 to ${mo.MAX_LINES} lines.`);
  const ss = await statements(sid);
  if (!ss.length) fail('Save the bank statement check first (Money, Bank statement check, Save this check): money-out lines belong to a saved statement.');
  let saved = 0, skipped = 0;
  const refused = [];
  for (const [i, x] of list.entries()) {
    const c = mo.cleanLine(x);
    if (c.error) { refused.push({ i, why: c.error }); continue; }
    const l = c.line;
    if (!ss.some((s) => l.d >= s.from && l.d <= s.to)) { refused.push({ i, why: `${l.d} is not inside a saved statement (${ss.map((s) => `${s.from} to ${s.to}`).join(', ')}).` }); continue; }
    const ref = lineRef(sid, l.key);
    const made = await db().runTransaction(async (tx) => {
      if ((await tx.get(ref)).exists) return false;
      tx.create(ref, { ...l, by: admin.name, byEmail: admin.email, ...(admin.robot ? { robot: true } : {}), at: new Date() });
      return true;
    });
    if (made) saved += 1; else skipped += 1;
  }
  if (saved) await log(sid, admin, 'Money-out bank lines saved', `${saved} ${saved === 1 ? 'line' : 'lines'}${skipped ? `, ${skipped} already saved` : ''}. A note of what the bank shows; nothing about the money changes`);
  return { ok: true, saved, skipped, refused };
});

/**
 * Claude or a super admin: suggest bookings. rows: up to 50 (moneyout.js cleanRow). Each is checked lightly now (its lines are saved;
 * a payout fee's request exists) and fully when a super admin checks them. Returns { saved: [id], skipped: [{ id, status }],
 * refused: [{ i, id?, why }] }. Nothing else changes.
 */
export const adminBookOutSuggest = onCall(async (req) => {
  const { sid, rows } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true, robot: true });
  if (!admin.robot && !admin.super) throw new HttpsError('permission-denied', 'Only a super admin (or Claude for them) can suggest these.');
  const list = Array.isArray(rows) ? rows : [];
  if (!list.length || list.length > mo.MAX_SUGGEST) fail(`Send 1 to ${mo.MAX_SUGGEST} rows.`);
  const saved = [], skipped = [], refused = [];
  // 2.42.1: what is already in the ledger as other money, read once (every saved line, other money and request).
  let seen = null;
  const ledgerNow = async () => {
    if (!seen) {
      const [lines, others, requests] = await Promise.all([ledger.allData(col(sid, 'bankOut'), 'key', 'money-out bank lines'),
        otherOut(sid), ledger.allData(col(sid, 'requests'), 'no', 'requests')]);
      seen = { lines: new Map(lines.map((l) => [l.key, l])), known: mo.inLedger(lines, { others, payouts: mo.payoutsOf(requests) }) };
    }
    return seen;
  };
  for (const [i, x] of list.entries()) {
    // 2.93.0: money in with no member: one saved statement line (Bank and fixes keeps every line), checked fully when a super admin checks.
    if (x && x.kind === IN_KIND) {
      const c = cleanIn(x, mo.cleanReason(x.reason, { robot: !!admin.robot }), mo.hash8);
      if (c.error) { refused.push({ i, why: c.error }); continue; }
      const k = `bank line ${mo.shortKey(c.row.items[0].key)}`, line = (await db().doc(`${S(sid)}/bankLines/${c.row.items[0].key}`).get()).data();
      if (!line) { refused.push({ i, id: c.row.id, why: `${k} is not saved: upload the statement in Bank and app first.` }); continue; }
      // 2.125.1: what Claude may not suggest is never saved as its suggestion: the row would only stand in a person's way.
      const stop = robotStop(line.in, line.desc);
      if (admin.robot && stop) { refused.push({ i, id: c.row.id, why: `${k} ${stop}.` }); continue; }
      const was = await saveRow(sid, admin, c.row, { takeOver: !!stop });
      if (was) skipped.push({ id: c.row.id, status: was }); else saved.push(c.row.id);
      continue;
    }
    const c = mo.cleanRow(x, { robot: !!admin.robot });
    if (c.error) { refused.push({ i, why: c.error }); continue; }
    const r = c.row;
    const missing = [];
    for (const it of r.items) if (!(await lineRef(sid, it.key).get()).exists) missing.push(mo.shortKey(it.key));
    if (missing.length) { refused.push({ i, id: r.id, why: `bank line ${missing.slice(0, 5).join(', ')}${missing.length > 5 ? ` and ${missing.length - 5} more` : ''} not saved: save the money-out lines first.` }); continue; }
    if (r.kind === 'payoutFee' && !(await db().doc(`${S(sid)}/requests/${r.request}`).get()).exists) { refused.push({ i, id: r.id, why: `${r.request} was not found.` }); continue; }
    const now = await ledgerNow(), inL = mo.alreadyIn(r, now.lines, now.known);
    if (inL) { refused.push({ i, id: r.id, why: `${inL}.` }); continue; }
    const was = await saveRow(sid, admin, r);
    if (was) skipped.push({ id: r.id, status: was }); else saved.push(r.id);
  }
  if (saved.length) {
    await log(sid, admin, 'Money out bookings suggested', `${saved.length} (${saved.slice(0, 10).join(', ')}${saved.length > 10 ? ` and ${saved.length - 10} more` : ''})`
      + '. Suggestions only: a super admin checks them in Fix the money and a different full admin approves');
  }
  return { ok: true, saved, skipped, refused };
});

/**
 * Save a suggested booking (open), or the status of the one already there (an id is never written over). takeOver (2.125.1): Claude may
 * not suggest this line, so a person's suggestion takes over Claude's open one: it is theirs from now, also for who may approve it.
 * A new time (at) too, so a fix asked before it does not count it (readFacts before).
 */
async function saveRow(sid, admin, r, { takeOver = false } = {}) {
  const ref = rowRef(sid, r.id);
  return db().runTransaction(async (tx) => {
    const cur = await tx.get(ref);
    const old = cur.exists ? cur.data() : null, over = !!old && takeOver && !admin.robot && old.status === 'open' && old.robot === true;
    if (old && !over) return old.status || 'open';
    const row = { ...r, status: 'open', by: admin.name, byEmail: admin.email, ...(admin.robot ? { robot: true } : {}), at: new Date() };
    if (!over) tx.create(ref, row);
    else {
      tx.set(ref, row);
      log(sid, admin, 'Money out suggestion taken over from Claude', `${r.id}, ${R(r.amount)}: Claude may not suggest this line, so it is now suggested by ${admin.name}. A different full admin approves`, tx);
    }
    return '';
  });
}

/** A full admin (a person, never Claude): drop an open booking, with why. It stays (dropped) and is never suggested again as it was. */
export const adminBookOutDrop = onCall(async (req) => {
  const { sid, id, reason } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  if (!ROW_ID.test(String(id || ''))) fail('Booking not found.');
  const why = reasonOf(reason);
  const ref = rowRef(sid, id);
  await db().runTransaction(async (tx) => {
    const cur = (await tx.get(ref)).data();
    if (!cur) fail('Booking not found.');
    if (cur.status !== 'open') fail(`${id} is ${cur.status} already.`);
    tx.update(ref, { status: 'dropped', droppedBy: admin.name, droppedByEmail: admin.email, droppedAt: new Date(), dropReason: why });
    log(sid, admin, 'Money out booking dropped', `${id} (${mo.rowWords(cur)}): ${why}`, tx);
  });
  return { ok: true, id };
});

/** Everything a check needs: open bookings (suggested at or before `before`), every saved line, request and other money record. read: as otherOut. */
async function readFacts(sid, { before = 0, read = ledger.wholeNow } = {}) {
  const [rows, lines, requests, others] = await Promise.all([
    ledger.allData(col(sid, 'outBookings').where('status', '==', 'open'), 'id', 'money out bookings'),
    ledger.rowsOf(read(sid, 'bankOut', 'key', 'money-out bank lines')),
    ledger.rowsOf(read(sid, 'requests', 'no')),
    otherOut(sid, read),
  ]);
  const open = rows.filter((r) => r && r.id && (!before || (rules.whenMs(r.at) || 0) <= before));
  const ids = [...new Set(open.map(mo.entryId))];
  const there = await Promise.all(ids.map((id) => ledger.ledgerRef(sid, id).get().then((d) => (d.exists ? id : ''))));
  const payouts = mo.payoutsOf(requests);
  return { open, lines, requests, others, facts: { lines: new Map(lines.map((l) => [l.key, l])), requests: new Map(requests.map((r) => [r.no, r])), others, payouts, entries: new Set(there.filter(Boolean)),
    known: mo.inLedger(lines, { others, payouts }) } };
}

/**
 * Hints for a super admin (pure): open money-out parts not named by any open booking, by month, with the line's words (admins
 * only), and for a line that looks like a payout plus a bank fee, which part of which request (paid, or approved and waiting).
 */
export function hintsOf({ lines, open, requests, others }) {
  const named = new Set(open.flatMap((r) => r.items.map((i) => i.key)));
  const st = mo.outState(lines, { requests, others });
  const byKey = new Map(lines.map((l) => [l.key, l]));
  const pays = mo.payoutsOf(requests);
  const waiting = requests.filter((r) => r && r.status === 'approved' && r.payout && Number(r.payout.amount) > 0)
    .map((r) => ({ no: r.no, n: Number(r.payout.part || 0), amount: ledger.cents(r.payout.amount), fee: ledger.cents(r.payout.fee), waiting: true }));
  return st.open.filter((p) => !named.has(p.key)).map((p) => {
    const l = byKey.get(p.key) || {};
    const near = (x) => x.day && (Date.parse(x.day) - Date.parse(p.d)) / 864e5 >= -mo.NEAR_DAYS && (Date.parse(x.day) - Date.parse(p.d)) / 864e5 <= mo.PAYOUT_DAYS;
    const fee = p.part === 'out' ? [...pays.filter((x) => !(x.fee > 0) && near(x) && x.amount < p.amount && p.amount - x.amount <= mo.FEE_MAX), ...waiting.filter((x) => x.amount < p.amount && p.amount - x.amount - x.fee <= mo.FEE_MAX && p.amount - x.amount - x.fee > 0)]
      .map((x) => ({ request: x.no, part: x.n, amount: ledger.cents(p.amount - x.amount - (x.waiting ? x.fee : 0)), ...(x.waiting ? { waiting: true } : {}) }))[0] : null;
    return { key: p.key, part: p.part, d: p.d, amount: p.amount, month: String(p.d).slice(0, 7), desc: String(l.desc || '').slice(0, 60), ...(fee ? { fee } : {}),
      looksLikeCharge: p.part === 'fee' || /\b(fee|fees|charge|charges)\b/i.test(String(l.desc || '')) };
  });
}

/** What the admin sees for one booking: numbers, dates, amounts, the reason and who suggested it. */
const shown = (r) => ({ id: r.id, kind: r.kind, amount: r.amount, words: mo.rowWords(r), reason: r.reason, by: r.by || '', at: r.at || null,
  ...(r.request ? { request: r.request, part: r.part } : {}), ...(r.month ? { month: r.month } : {}), lines: (r.parts || r.items || []).length, ...(r.why ? { why: r.why } : {}) });

/** Bookings dropped in the last 7 days, shown as gone (with who and why). */
async function recentlyDropped(sid) {
  const since = Date.now() - FIX_DAYS * 864e5;
  const rows = await ledger.allData(col(sid, 'outBookings').where('status', '==', 'dropped'), 'id', 'money out bookings');
  return rows.filter((r) => (rules.whenMs(r.droppedAt) || 0) >= since).map((r) => ({ ...r, why: `dropped by ${r.droppedBy || 'an admin'}: ${r.dropReason || ''}` }));
}

/**
 * The check (a dry run, for adminBookOut and Fix the money's overview): { okRows, hand, gone, wait, later, summary, waiting, open
 * (hints), counts: { open parts not booked, their total } }. Nothing is saved.
 */
export async function bookOutDry(sid, admin, read) {
  const before = Date.now();
  const d = await readFacts(sid, { read });
  const plan = await planAll(sid, d, admin);
  const take = plan.ok.slice(0, mo.MAX_ROWS), later = plan.ok.slice(take.length);
  const hints = [...hintsOf(d), ...await inHintsFor(sid, d.open)]; // 2.93.0: and money-in lines with the bank's interest wording
  const st = mo.outState(d.lines, { requests: d.requests, others: d.others });
  return { before, plan, take, later,
    dry: { okRows: take.map(shown), hand: plan.hand.map(shown), wait: plan.wait.map(shown), gone: [...plan.gone, ...(await recentlyDropped(sid))].map(shown), later: later.length,
      summary: mo.summaryOf({ ok: take, hand: plan.hand, wait: plan.wait }), waiting: await waitingFix(sid, mo.KIND, KEY), hints,
      counts: { open: st.open.length, openTotal: ledger.cents(st.open.reduce((t, p) => t + p.amount, 0)), booked: st.booked, payout: st.payout, other: st.other, lines: d.lines.length,
        inLedger: st.groups } } };
}

/** 2.93.0: every open booking checked: money out by moneyout.planRows (unchanged), money in with no member by adminmoneyin.planIn. */
async function planAll(sid, d, admin) {
  const out = mo.planRows(d.open.filter((r) => !isIn(r)), d.facts, { own: ownBps(admin) }), ins = await planIn(sid, d.open.filter(isIn));
  return { ok: [...out.ok, ...ins.ok], hand: [...out.hand, ...ins.hand], gone: [...out.gone, ...ins.gone], wait: [...out.wait, ...ins.wait] };
}

/**
 * Super admins: check (dryRun: true) or ask. Asking needs a reason and at least one OK booking; nothing changes until a different
 * full admin approves it (and not the admin who suggested a booking in it).
 */
export const adminBookOut = onCall(async (req) => {
  const { sid, reason, dryRun } = req.data || {};
  const { admin } = await asSuper(req, sid);
  const { before, take, later, dry } = await bookOutDry(sid, admin);
  if (dryRun) return { ok: true, dryRun: true, ...dry };
  const why = reasonOf(reason);
  if (!take.length) fail('Nothing to ask for: no booking is OK now. Bookings shown as by hand are put right by hand; waiting ones need their payout marked paid first.');
  const bps = [...new Set(take.map((r) => r.bp).filter(Boolean))];
  const r = await askFix(sid, admin, { kind: mo.KIND, key: KEY, bps, reason: why, summary: dry.summary,
    data: { items: take.map(mo.rowKey), left: later.map(mo.rowKey), before, reason: why } });
  return { ...dry, ...r };
});

/**
 * The bookings, once a different full admin approved them (admin: the asker, "approved by" the approver, fixes.js). The plan is
 * worked out again: when its OK bookings are not exactly items and left, nothing is changed and approving fails. The approver may
 * not have suggested any of them. Then each is made in its own transaction, checked once more; one that cannot be made any more is
 * skipped (with why) and stays open. Returns { ok, booked: [{ id, entry, amount, kind }], total, skipped: [{ id, why }] }.
 */
export async function makeBookings(sid, admin, society, { items, left, before } = {}) {
  const asked = (Array.isArray(items) ? items : []).map(String).filter((k) => ROW_ID.test(k.split('|')[0]));
  if (!asked.length) fail('Nothing was asked. Ask again from Fix the money.');
  const d = await readFacts(sid, { before: Number(before) || 0 });
  const plan = await planAll(sid, d, admin);
  const now = plan.ok.map(mo.rowKey), want = [...asked, ...(Array.isArray(left) ? left.map(String) : [])];
  if (now.slice().sort().join(',') !== want.slice().sort().join(',')) {
    const gone = want.filter((k) => !now.includes(k)), extra = now.filter((k) => !want.includes(k));
    fail(`The records changed since this was asked${gone.length ? `: ${gone.slice(0, 5).map((k) => k.split('|')[0]).join(', ')}${gone.length > 5 ? ` and ${gone.length - 5} more` : ''} ${gone.length === 1 ? 'is' : 'are'} no longer OK` : ''}`
      + `${extra.length ? `${gone.length ? ';' : ':'} ${extra.length} more ${extra.length === 1 ? 'booking is' : 'bookings are'} OK now` : ''}. Nothing was changed. Choose Not accepted, then check again in Fix the money.`);
  }
  const rows = plan.ok.filter((r) => asked.includes(mo.rowKey(r)));
  const mine = rows.find((r) => rules.sameAdmin(admin.approvedByEmail, r.byEmail));
  // 2.89.0: not while this super admin confirms alone (fixes.js approverAlone); then the fix keeps that it was (aloneUsed).
  if (mine && admin.approverAlone) admin.aloneUsed = true;
  else if (mine) fail(`You suggested ${mine.id}${mine.robot ? ' (Claude works for you)' : ''}, so a different full admin must approve these. Nothing was changed.`);
  const at = new Date(), booked = [], skipped = [];
  for (const r of rows) {
    try { booked.push(await (isIn(r) ? makeIn(sid, admin, r, at) : makeOne(sid, admin, r, at))); } catch (e) { skipped.push({ id: r.id, why: String((e && e.message) || e).slice(0, 200) }); }
  }
  // 2.93.0: total is money out, as before; money in with no member is said apart (never added to money out).
  const total = ledger.cents(booked.filter((b) => b.dir !== 'in').reduce((t, b) => t + b.amount, 0)), totalIn = ledger.cents(booked.filter((b) => b.dir === 'in').reduce((t, b) => t + b.amount, 0));
  await log(sid, admin, 'Money out booked from the bank statement', `${booked.length} ${booked.length === 1 ? 'booking' : 'bookings'}, ${R(total)} out${totalIn ? ` and ${R(totalIn)} in` : ''} in all (${booked.map((b) => `${b.entry} ${R(b.amount)}${b.dir === 'in' ? ' in' : ''}`).join(', ') || 'none'})`
    + `${skipped.length ? `; ${skipped.length} skipped (${skipped.map((s) => s.id).join(', ')})` : ''}. Run the money check to see it.`);
  return { ok: true, booked, total, ...(totalIn ? { totalIn } : {}), skipped };
}
registerFix(mo.KIND, { label: mo.LABEL, run: (sid, admin, society, d) => makeBookings(sid, admin, society, d) });

/**
 * One booking, in its own transaction: the booking, its lines, its ledger entry (it must not be there) and, for a payout fee, the
 * request are read again and rowCheck runs on them; then the entry is made, each line's part is marked booked and the booking done.
 */
async function makeOne(sid, admin, r, at) {
  const ref = rowRef(sid, r.id), eRef = ledger.ledgerRef(sid, mo.entryId(r));
  const refs = r.items.map((i) => lineRef(sid, i.key));
  const reqRef = r.kind === 'payoutFee' ? db().doc(`${S(sid)}/requests/${r.request}`) : null;
  // A cost is checked against other money and every payment to a family (paid, or approved and waiting), read just before.
  // 2.42.1: every booking is checked against the lines already in the ledger as other money (inLedger), from every saved line.
  const [others, allReqs, allLines] = await Promise.all([otherOut(sid), ledger.allData(col(sid, 'requests'), 'no', 'requests'),
    ledger.allData(col(sid, 'bankOut'), 'key', 'money-out bank lines')]);
  const known = mo.inLedger(allLines, { others, payouts: mo.payoutsOf(allReqs) });
  return db().runTransaction(async (tx) => {
    const [s, e, q, ...ls] = await Promise.all([tx.get(ref), tx.get(eRef), reqRef ? tx.get(reqRef) : Promise.resolve(null), ...refs.map((x) => tx.get(x))]);
    if (!s.exists || s.data().status !== 'open') fail(`${r.id} is not open any more.`);
    if (e.exists) fail(`${mo.entryId(r)} is in the ledger already.`);
    const lines = new Map(ls.filter((x) => x.exists).map((x) => [x.data().key, x.data()]));
    const requests = new Map(q && q.exists ? [[r.request, q.data()]] : r.kind === 'cost' ? allReqs.map((x) => [x.no, x]) : []);
    const c = mo.rowCheck(s.data(), { lines, requests, others: r.kind === 'cost' ? others : [], payouts: mo.payoutsOf([...requests.values()]), known });
    if (c.state !== 'ok') fail(`${r.id}: ${c.why}.`);
    const entry = mo.bookEntry(s.data(), c, { by: admin.name, byEmail: admin.email, at });
    tx.create(eRef, entry);
    for (const p of c.parts) {
      const l = lines.get(p.key);
      tx.update(lineRef(sid, p.key), { booked: { ...(l.booked || {}), [p.part]: r.id }, bookedAt: at });
    }
    tx.update(ref, { status: 'done', entry: entry.id, doneAt: at, doneBy: String(admin.askedBy || admin.name).slice(0, 80), approvedBy: String(admin.approvedBy || '').slice(0, 80) });
    log(sid, admin, 'Money out booked', `${r.id}: ${mo.rowWords({ ...s.data(), day: c.day })} · ${entry.id} ${R(entry.amount)} out on ${c.day}`, tx);
    return { id: r.id, entry: entry.id, amount: entry.amount, kind: r.kind };
  });
}

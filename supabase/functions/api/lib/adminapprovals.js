// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.87.0, "One approvals inbox" (the rules are in approvals.js). To do > Approvals, full admins only:
//   adminApprovals        the inbox: everything Claude left for a person to decide, one line each, grouped by kind with counts (only
//                         reads; op 'count' for To do's line). Claude's proposals come from adminProposals itself, so the page shows
//                         exactly what that page would (this admin's own "may accept" and "may confirm").
//   adminApprovalOpen     expand one row: its slip (a link for 10 minutes) and its bank line's facts, served to this admin only and
//                         logged. It is kept that this admin opened it (approvalOpens/{id}); for a proposal, adminProposalOpen keeps it on
//                         the proposal too, exactly as on its card. Confirm in the inbox needs it.
//   adminApprovalsDecide  { step: 'accept' | 'confirm' | 'reject', keys, chip, note, ov? }: each ticked row is sent, one by one, to the route
//                         that already decides it (Claude's proposals, a top-up, a tie, the repairs, a fix, a flag), with every rule of
//                         that route checked there again: A is never B, the recorder is never B, the admin Claude works for is never B
//                         (unless a super admin's 2.85.2 override: on the proposal's own card, or since 2.88.6 several of Claude's
//                         proposals here with one reason, ov), never their own membership, the caps, the switch. The answer says which
//                         went through and why the others did not.
//                         2.88.8: Turn down with a typed reason (why) instead of a chip, for Claude's bank line repairs only (Dismiss on
//                         a repair row, one reason for one or several): each row is dropped by adminBankRepairDrop with that reason.
//                         2.88.9: 'unaccept', Take back my accept: each of Claude's proposals this admin accepted goes back to proposed
//                         through adminProposalDecide (which checks it again in the save); 25 a call, the same time budget.
//   adminClaudeAsk        "Ask Claude to fix this" on a payment or a bank line (full admins): kept as claudeAsks/{A-…} (never read from a
//                         browser), for Claude to read on its next run.
//   adminClaudeAsks       full admins and Claude: the asks (only reads); Claude (the robot) only: op 'answer' marks one answered with the
//                         proposal or flag it made, or why it cannot. Claude never acts on an ask beyond proposing.
// 2.87.2 (the review of 2.87.0): an opening counts only when something was shown (a slip that should show did, and a row that changes
// money showed a slip or a bank line) and only for the version opened (approvals.js versionOf); Confirm and Turn down take only fixes
// asked from here; the undo check also knows recordedByEmail and names; turn-down notes never hold 9 or more digits; To do's count is
// kept for 2 minutes for each admin (approvalCounts/{email}) and read again at once after anything is decided here.
// Claude's undo suggestions are accepted, then a different full admin confirms; 2.89.0: the same two under Payments recorded twice on To do
// (admindoubles.js). 2.89.0: while "Super admin confirms alone" is on (alone.js), a super admin confirms alone what needs a different
// admin here too: still Accept, Open, then Confirm, and never about their own membership. Never Claude (asAdmin refuses
// the robot on every call but adminClaudeAsks), never a view as a member (app.js refuses every change in a view).
import { onCall, fail, db, env, ApiError } from './core.js';
import { asAdmin, log, nextNo, notOwnBp } from './adminauth.js';
import * as rules from './rules.js';
import * as ledger from './ledger.js';
import * as AP from './approvals.js';
import * as P from './proposals.js';
import { effectLines, isLikely, proofLines } from './propeffect.js'; // 2.105.0
import * as A from './admin.js';
import { adminFixDecide, approveBlock } from './fixes.js';
import { acceptCopy } from './admindoubles.js';
import { cardBlock } from './claim.js';
import { confirmByBlock } from './confirmby.js'; // 2.103.0
import { isAlone, isOwnBp, ALONE_WORDS } from './alone.js'; // 2.89.0
import { robotFor } from './robot.js';
import { hasSlip } from './topup.js';
import { topUpFacts } from './admintopup.js';
import { rand } from './fmt.js';
import { recordIssue } from './errlog.js';
import { timeBudget, CPU_BUDGET_MS } from './budget.js';
import { cashFeeSync } from './admincashfee.js';
import { copyLinesOf, mayTake } from './undoneline.js';

const S = (sid) => `societies/${sid}`;
const c2 = (n) => Math.round(Number(n || 0) * 100) / 100;
const DAY = 864e5;
const payRef = (sid, no) => db().doc(`${S(sid)}/payments/${no}`);
const openRef = (sid, key) => db().doc(`${S(sid)}/approvalOpens/${AP.openId(key)}`);
const askRef = (sid, no) => db().doc(`${S(sid)}/claudeAsks/${no}`);
const askIndexRef = (sid) => db().doc(`${S(sid)}/private/claudeAsks`);
/** To do's count, kept for each admin (never read from a browser), and the time it was last cleared (any decision in the inbox). */
const countRef = (sid, email) => db().doc(`${S(sid)}/approvalCounts/${String(email || '').toLowerCase()}`);
const clearedRef = (sid) => db().doc(`${S(sid)}/private/approvalCounts`);
/** Another route, as this same admin (their sign-in, so every rule of that route applies to them). */
const sub = (req, data) => ({ ...req, data: { sid: (req.data || {}).sid, ...data } });
const errText = (e) => String((e && e.message) || e).slice(0, 300);
/** The fields of a confirmed payment the inbox needs (a top-up suggestion, an undo suggestion and who recorded it). */
const PAY_FIELDS = ['no', 'bp', 'amount', 'status', 'paidOn', 'file', 'driveUrl', 'archived', 'recordedBy', 'recordedByEmail', 'recordedByName', 'proofAddedBy', 'proofAddedByEmail', 'restored', 'topUpSuggest', 'topUpOpen', 'robotUndo'];
/** Fixes the inbox sends (fixes.js kinds), marked approvals: true so the second admin finds them here too (and in To do as before). */
const INBOX_FIXES = AP.INBOX_FIXES;
const OPEN_KEEP = 20, SLIPS_MAX = 4, LINES_MAX = 4;

/* ---------------- the inbox ---------------- */

/** Everything waiting for a person, as rows (approvals.js), with whether this admin opened each one. */
async function collect(req, sid, admin, society) {
  const col = (c) => db().collection(`${S(sid)}/${c}`);
  // 2.88.2: the whole-collection reads are kept while the collection does not change (ledger.keptData).
  const kept = (c, id, q, key, what) => ledger.keptData(`${S(sid)}/${c}`, id, q, key, what);
  const [props, confirmed, toCheck, lines, ties, deps, repairs, flags, fixes, asks, boss, bothReal] = await Promise.all([
    A.adminProposals(sub(req, {})).catch((e) => ({ list: [], kinds: [], error: errText(e) })),
    kept('payments', 'inbox-confirmed', ledger.only(col('payments').where('status', '==', 'confirmed'), PAY_FIELDS), 'no', 'payments'),
    col('payments').where('status', '==', 'to-check').limit(1000).get().then((x) => x.docs.map((d) => d.data())),
    kept('bankLines', 'inbox', ledger.only(col('bankLines'), ['key', 'd', 'in', 'suggest']), 'key', 'bank lines'),
    kept('statementLines', 'inbox', ledger.only(col('statementLines'), ['key', 'payNos', 'batch', 'pendingTopUp']), 'key', 'statement lines'),
    kept('deposits', 'inbox', ledger.only(col('deposits'), ['id', 'lineKey', 'status', 'payNo', 'alsoPays', 'sameAs']), 'id', 'deposits'),
    col('bankRepairs').where('status', '==', 'open').limit(500).get().then((x) => x.docs.map((d) => ({ id: d.id, ...d.data() }))),
    A.adminClaudeFlags(sub(req, {})).catch(() => ({ flags: [] })),
    col('fixes').where('status', 'in', ['to-check', 'running']).limit(500).get().then((x) => x.docs.map((d) => d.data())),
    col('claudeAsks').where('status', '==', 'cannot').limit(200).get().then((x) => x.docs.map((d) => d.data())),
    robotFor(sid),
    col('doubleChecks').where('decision', '==', 'both-real').limit(ledger.LEDGER_MAX).get().then((x) => new Set(x.docs.map((d) => d.data().key))),
  ]);
  const bossEmail = String((boss && boss.email) || '').toLowerCase();
  const rows = [];
  // Each row's version now (approvals.js versionOf), from the record it comes from: an opening counts only for the same version.
  const recs = new Map();
  const add = (row, rec) => { recs.set(row.key, rec); rows.push(row); };
  // Claude's proposals: as adminProposals worked them out for this admin. A kind switched off is frozen (a put-back a person asked is not).
  const off = new Set((props.kinds || []).filter((k) => !k.on).map((k) => k.kind));
  for (const p of (props.list || []).filter((x) => ['proposed', 'accepted'].includes(x.statusNow))) {
    const r = AP.propRow(p);
    if ((off.has(p.kind) || props.on === false) && p.kind !== 'putBack' && !(P.kindOf(p.kind) || {}).person) { /* 2.93.0: nor one a person asked (amountDown) */ const why = "Claude's proposals of this kind are switched off: waiting ones are frozen."; if (r.next === 'accept') r.mayAccept = why; else r.mayConfirm = why; }
    add(r, p);
  }
  for (const p of confirmed.filter((x) => x.topUpSuggest && !x.topUpOpen)) add(AP.topUpSuggestRow(p, admin), p);
  for (const p of toCheck.filter((x) => x.topUpOf && x.topUp && (x.topUp.suggestedBy || x.topUp.proposal))) {
    const own = isOwnBp(admin, p.bp) ? `${p.no} is about your own membership. A different admin must confirm it.` : '';
    add(AP.topUpWaitRow(p, confirmByBlock(society, admin) || own || cardBlock(admin.email, p, isAlone(admin)) || 'yes'), p); // 2.89.0: cardBlock (the same two rules, claim.js)
  }
  // Claude's tie suggestions (not the money check's, marked from 'check'), while every line of it is still free and no tie fix waits for it.
  const busy = new Set([...ties.map((t) => t.key), ...deps.filter((d) => d.lineKey && d.status !== 'deleted').map((d) => d.lineKey)]);
  const asked = new Set(fixes.filter((f) => f.kind === 'tieLines').flatMap((f) => ((f.data || {}).ties || []).flatMap((t) => t.keys || [])));
  const bpOf = new Map(confirmed.map((p) => [p.no, p.bp]));
  const said = lines.filter((x) => x.suggest && !x.suggest.from && (x.suggest.payNos || []).length && (x.suggest.keys || [x.key])[0] === x.key);
  // 2.99.2: the line of an undone copy is free for the payment it is a copy of (undoneline.js); only the lines Claude named are looked at, and accepting it
  // checks the rest (checkTies).
  const mine = new Set(said.flatMap((l) => l.suggest.keys || [l.key]).filter((k) => busy.has(k)));
  const copies = !mine.size ? new Map() : await copyLinesOf(sid, { ties: ties.filter((t) => mine.has(t.key)), deposits: deps.filter((d) => mine.has(d.lineKey)), depKey: new Map(deps.map((d) => [d.id, d.lineKey])), payments: confirmed });
  for (const l of said) {
    const keys = l.suggest.keys || [l.key];
    if (keys.some((k) => (busy.has(k) && !(copies.has(k) && mayTake(copies.get(k), l.suggest.payNos, () => copies.get(k).to))) || asked.has(k))) continue;
    add(AP.tieSuggestRow(l, [...new Set(l.suggest.payNos.map((n) => bpOf.get(n)).filter(Boolean))], admin), l);
  }
  // Claude's repairs: the open rows, while no repair fix waits (then the fix is the row to confirm).
  if (!fixes.some((f) => f.kind === 'bankRepair')) for (const r of repairs) add(AP.repairRow(r, admin), r);
  // 2.89.1: not a pair decided "Both are real": it is not a copy, and To do does not list or count it either (robotread.copyRows).
  for (const p of confirmed.filter((x) => x.robotUndo && x.robotUndo.copyOf && !x.robotUndo.dismissed && !x.restored && !bothReal.has(rules.pairKey(x.no, x.robotUndo.copyOf)))) add(AP.undoRow(p, admin, bossEmail), p);
  for (const f of fixes.filter((x) => x.approvals && INBOX_FIXES.includes(x.kind))) {
    const own = isOwnBp(admin, [f.bp, ...(f.bps || [])]) ? 'It is about your own membership. A different admin must approve it.' : '';
    add(AP.fixRow(f, approveBlock(f, admin) || own || AP.fixConfirmBlock(f, admin, bossEmail)), f);
  }
  for (const f of (flags.flags || []).filter((x) => x.status === 'open')) add(AP.flagRow(f), f);
  for (const a of asks) add(AP.askRow(a), a);
  for (const r of rows) r.changes = AP.changesOf(r); // the Confirm limits: 10 that change money, 25 in all
  // Whether this admin opened each row (the server's record): a proposal's own record is used for it as well.
  const snaps = rows.length ? await db().getAll(...rows.map((r) => openRef(sid, r.key))) : [];
  const now = Date.now();
  snaps.forEach((s, i) => {
    const d = (s.exists && s.data()) || {}, r = rows[i], rec = recs.get(r.key), v = AP.versionOf(r.key, rec);
    r.opened = AP.openedFresh(d.opened, admin.email, now, v);
    // 2.88.2: where the row stands for this admin (accepted by them and waiting, theirs to confirm, refused last time) and what it may be
    // ticked for. Only who took step A's first name goes to the page, never an email.
    const a = AP.stepAOf(r.key, rec);
    if (isAlone(admin)) r.alone = true; // 2.89.0: what this admin accepted is theirs to confirm too, when the rules let them
    Object.assign(r, AP.rowState(r, a, admin.email, AP.refusedFresh(d.refused, admin.email, v, now)), a ? { aName: AP.firstName(a.name) } : {});
    if (AP.inlineKind(r)) r.inline = true; // 2.88.3: its evidence can show on the row (the server checks again: adminApprovalOpen 'inline')
  });
  return { rows, proposalsError: props.error || '' };
}

/** Full admins (people): { op?: 'count' } -> { groups, rows, counts, limits, chips } (or { counts } for To do's line). Only reads. */
export const adminApprovals = onCall(async (req) => {
  const { sid, op } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true });
  // 2.87.2: To do asks for the count on every load; the whole inbox is read at most every 2 minutes for each admin, and at once after
  // anything was decided here (adminApprovalsDecide clears it). Decisions made on the older pages show within the 2 minutes.
  if (op === 'count') {
    const [mine, cleared] = await db().getAll(countRef(sid, admin.email), clearedRef(sid));
    if (AP.countFresh(mine.data(), cleared.data())) return { ok: true, counts: mine.data().counts };
  }
  const from = new Date(); // before reading, so a decision made while reading is never hidden by this count
  const { rows, proposalsError } = await collect(req, sid, admin, society);
  const counts = AP.countsOf(rows);
  await countRef(sid, admin.email).set({ from, counts }).catch(() => {}); // only a shortcut: a failed save is read again next time
  if (op === 'count') return { ok: true, counts };
  return { ok: true, groups: AP.groupRows(rows), rows, counts, super: !!admin.super, ...(isAlone(admin) ? { alone: true } : {}), chips: AP.CHIPS, ...(proposalsError ? { proposalsError } : {}),
    limits: { money: AP.MONEY_MAX, records: AP.RECORDS_MAX, step: AP.STEP_MAX, openHours: AP.OPEN_HOURS } };
});

/* ---------------- expanding one row: its evidence ---------------- */

/**
 * A slip to open: a link for 10 minutes (or the Google Drive link of a slip moved there, 2.66.0), or null (no slip, or it could not be
 * served: the caller fails when the payment has a slip, 2.87.2).
 */
async function slipOf(p) {
  if (!p || !hasSlip(p)) return null;
  const drive = /^https:\/\/drive\.google\.com\//.test(String(p.driveUrl || '')) ? String(p.driveUrl) : '';
  if (p.file) { try { return { payNo: p.no, url: await env.files.signedUrl(p.file, 600) }; } catch (e) { if (!drive) return null; } }
  return drive ? { payNo: p.no, drive } : null;
}
/** A saved bank line's facts (as adminProposalOpen gives them), or null. */
async function lineOf(sid, key) {
  if (!/^L[0-9a-f]{16}$/.test(String(key || ''))) return null;
  const l = (await db().doc(`${S(sid)}/bankLines/${key}`).get()).data();
  return l ? { key, d: l.d || '', in: c2(l.in), bal: c2(l.bal), desc: String(l.desc || '') } : null;
}
const payOf = async (sid, no) => (/^P-\d{4,6}$/.test(String(no || '')) ? (await payRef(sid, no).get()).data() || null : null);
/** The bank lines tied to a payment now (topup.js ties: each saved line once). */
const tiedKeys = async (sid, no) => { try { return (await topUpFacts(sid, no)).ties.map((t) => t.key).filter(Boolean); } catch (e) { return []; } };

/** 2.87.2: a slip that should show and did not. Nothing is kept as opened; the row shows these words. */
const SLIP_FAILED = (no) => `Could not load the slip${no ? ` of ${no}` : ''}; try again.`;

/**
 * What expanding a row shows: { slips: [{ payNo, url | drive }], lines: [{ key, d, in, bal, desc }], facts: [[label, value]], v, seen? }. v: the
 * row's version (approvals.js versionOf), from the record read here. A proposal is opened through adminProposalOpen (kept on the proposal
 * as on its card); everything else is read here. Fails (and nothing is kept as opened) when a payment that has a slip could not show it.
 */
async function evidence(req, sid, key) {
  const kind = AP.kindOfKey(key), id = AP.idOfKey(key);
  const out = { slips: [], lines: [], facts: [], v: '' };
  const slips = async (nos) => {
    for (const n of [...new Set(nos)].filter(Boolean).slice(0, SLIPS_MAX)) {
      const p = await payOf(sid, n), s = await slipOf(p);
      if (s) out.slips.push(s); else if (hasSlip(p)) fail(SLIP_FAILED(n));
    }
  };
  const lines = async (keys) => { for (const k of [...new Set(keys)].filter(Boolean).slice(0, LINES_MAX)) { const l = await lineOf(sid, k); if (l) out.lines.push(l); } };
  /** A proposal's own opening (adminProposalOpen keeps it on the proposal; B's Confirm there needs it). */
  const viaProposal = async (no) => {
    const prop = (await db().doc(`${S(sid)}/proposals/${no}`).get()).data();
    if (!prop) fail('Proposal not found.');
    const pay = await payOf(sid, (prop.target || {}).payNo);
    if (hasSlip(pay)) {
      let r = null;
      // The proposal route's own refusals (its status, a slip no longer kept) say why; a link that could not be made says try again.
      try { r = await A.adminProposalOpen(sub(req, { no, what: 'slip' })); } catch (e) { if (e instanceof ApiError) throw e; fail(SLIP_FAILED(pay.no)); }
      if (!r || !(r.url || r.drive)) fail(SLIP_FAILED(pay.no));
      out.slips.push({ payNo: pay.no, ...(r.url ? { url: r.url } : { drive: r.drive }) });
    }
    if (prop.needLine !== false) { try { const r = await A.adminProposalOpen(sub(req, { no, what: 'line' })); if (r.line) out.lines.push(r.line, ...(r.more || [])); if (r.facts) { out.facts.push(...r.facts); out.seen = true; } } catch (e) { out.facts.push(['Bank line', errText(e)]); } }
    // 2.88.0 (declinePending, "no money in the bank"): the saved statement's money-in lines of those days, opened as on its card.
    if (prop.needStatement) {
      try {
        const r = await A.adminProposalOpen(sub(req, { no, what: 'statement' }));
        const st = r.statement || {};
        const amt = c2((prop.change || {}).amount), same = (st.lines || []).filter((l) => c2(l.in) === amt).length;
        out.facts.push(['Bank statement', `${st.from} to ${st.to}: ${(st.lines || []).length} money-in lines, ${same} of ${rand(amt)}`]);
        // The security review of #340: which saved statements hold those days, and how many lines each has.
        out.facts.push(['Saved statements', (st.saved || []).map((x) => `${x.from} to ${x.to} (${x.count} lines)`).join('; ') || 'none']);
        for (const l of st.lines || []) out.lines.push(l);
      } catch (e) { out.facts.push(['Bank statement', errText(e)]); }
    }
    // 2.86.0 (moveToLine): the line it is on now is opened too, as on its card (B's Confirm needs both).
    if ((prop.change || {}).fromKey) {
      try { const r = await A.adminProposalOpen(sub(req, { no, what: 'from' })); if (r.line) { out.lines.push(r.line); out.facts.push(['Now on bank line', `${r.line.d} ${rand(r.line.in)}`]); } } catch (e) { out.facts.push(['Bank line it is on now', errText(e)]); }
    }
    out.facts.push(['Why', String(prop.reason || '')]);
    return prop;
  };
  if (kind === 'prop') { await viaProposal(id); out.v = AP.versionOf(key, (await db().doc(`${S(sid)}/proposals/${id}`).get()).data()); }
  else if (kind === 'tus') {
    const p = await payOf(sid, id); if (!p || !p.topUpSuggest) fail(`${id} has no top-up suggestion any more.`);
    out.v = AP.versionOf(key, p);
    await slips([id]); await lines(p.topUpSuggest.key ? [p.topUpSuggest.key] : await tiedKeys(sid, id));
    out.facts.push(['Recorded as', rand(p.amount)], ['Claude suggests', `${rand(p.topUpSuggest.total)} (${rand(p.topUpSuggest.diff)} more)`]);
  } else if (kind === 'tuw') {
    const p = await payOf(sid, id); if (!p || !p.topUpOf) fail(`${id} is not a top-up.`);
    const t = p.topUp || {};
    out.v = AP.versionOf(key, p);
    if (t.proposal) {
      const prop = await viaProposal(t.proposal);
      if (prop.effect) out.facts.push(['If you do this', effectLines(prop.effect).join(' ')]); // 2.105.0: a proposal's own row has it already
      for (const l of proofLines(prop.evidence)) out.facts.push(['Checked', l]);
    }
    else { await slips([p.topUpOf]); await lines(t.key ? [t.key] : await tiedKeys(sid, p.topUpOf)); }
  } else if (kind === 'tie') {
    const l = (await db().doc(`${S(sid)}/bankLines/${id}`).get()).data();
    if (!l || !l.suggest) fail('This suggestion is not on the bank line any more.');
    out.v = AP.versionOf(key, l);
    await lines(l.suggest.keys || [id]); await slips(l.suggest.payNos || []);
  } else if (kind === 'rep') {
    const r = (await db().doc(`${S(sid)}/bankRepairs/${id}`).get()).data();
    if (!r) fail('Row not found.');
    out.v = AP.versionOf(key, r);
    if (r.kind === 'move') { await lines([r.lineKey]); await slips([r.fromPayNo, r.toPayNo]); } else await slips([r.payNo, r.sameAs]);
    out.facts.push(['Claude says', String(r.evidence || '')]);
  } else if (kind === 'undo') {
    const p = await payOf(sid, id); if (!p || !p.robotUndo) fail(`${id} has no undo suggestion any more.`);
    out.v = AP.versionOf(key, p);
    await slips([id, p.robotUndo.copyOf]); await lines(await tiedKeys(sid, id));
    const l = p.robotUndo.line || {};
    out.facts.push(['Bank line (Claude read)', `${l.date || ''} ${rand(c2(l.amount))}, balance ${rand(c2(l.bal))}`], ['Copy of', String(p.robotUndo.copyOf || '')]);
  } else if (kind === 'fix') {
    const f = (await db().doc(`${S(sid)}/fixes/${id}`).get()).data();
    const notHere = AP.inboxFixBlock(f, id);
    if (notHere) fail(notHere);
    out.v = AP.versionOf(key, f);
    if (f.kind === 'tieLines') { const ts = (f.data || {}).ties || []; await lines(ts.flatMap((t) => t.keys || [])); await slips(ts.flatMap((t) => t.payNos || [])); }
    out.facts.push(['What', String(f.summary || '')], ['Asked by', `${f.askedBy || ''}: ${f.reason || ''}`]);
    if (f.kind === 'bankRepair') out.facts.push(['Rows', ((f.data || {}).items || []).map((x) => String(x).split('|')[0]).join(', ')]);
  } else if (kind === 'flag') {
    const all = (await A.adminClaudeFlags(sub(req, { dismissed: true }))).flags || [];
    const f = all.find((x) => x.id === id); if (!f) fail('Flag not found.');
    out.v = AP.versionOf(key, f);
    const t = f.target || {};
    await slips([t.no, ...String(t.pair || '').split('+')].filter((n) => /^P-/.test(String(n)))); await lines([t.lineKey]);
    out.facts.push(['Claude says', String(f.reason || '')]);
  } else if (kind === 'ask') {
    const a = (await askRef(sid, id).get()).data(); if (!a) fail('Ask not found.');
    out.v = AP.versionOf(key, a);
    if (a.what === 'payment') { await slips([a.ref]); await lines(await tiedKeys(sid, a.ref)); } else await lines([a.ref]);
    out.facts.push(['Claude says', AP.CANNOT[(a.answer || {}).why] || '']);
  }
  out.facts = out.facts.filter(([, v]) => String(v || '').trim());
  return out;
}

/**
 * Full admins (people): { key } -> { slips, lines, facts }. Kept as opened by this admin and logged (numbers only).
 * 2.88.3: { op: 'inline', keys } (at most 25) -> { rows: [{ key, lines, facts }], refused: [{ key, why }], remaining }: the evidence of
 * Claude's proposals that move no money, shown on their rows (approvals.inlineBlock, inlineEvidence; the owner's decision of 25 Dec 2026).
 */
export const adminApprovalOpen = onCall(async (req) => {
  const { sid, key, op, keys } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  if (op === 'inline') return inlineOpen(sid, admin, keys);
  if (!AP.KEY_RE.test(String(key || ''))) fail('Not found.');
  const { v, seen, ...ev } = await evidence(req, sid, String(key)); // seen (2.108.0): a pair whose money added by hand has no bank line was shown
  // 2.87.2: a row that changes money and showed neither a slip nor a bank line is not opened (nothing to have looked at).
  if (AP.changesOf(await rowFacts(sid, String(key))) === 'money' && !ev.slips.length && !ev.lines.length && !seen) {
    fail(`Could not load a slip or a bank line for ${AP.idOfKey(key)}; try again. If it has neither, do it by hand on its own page.`);
  }
  await db().runTransaction(async (tx) => {
    const cur = (await tx.get(openRef(sid, key))).data() || {};
    const list = (Array.isArray(cur.opened) ? cur.opened : []).filter((o) => o && String(o.email).toLowerCase() !== admin.email);
    list.push({ email: admin.email, name: admin.name, at: new Date(), slips: ev.slips.length, lines: ev.lines.length, v });
    tx.set(openRef(sid, key), { ...cur, key, opened: list.slice(-OPEN_KEEP) }); // 2.88.2: a refusal kept on the row stays
    log(sid, admin, 'Opened in Approvals', `${key}: ${ev.slips.length} ${ev.slips.length === 1 ? 'slip' : 'slips'} (${ev.slips.map((s) => s.payNo).join(', ') || 'none'}), ${ev.lines.length} bank ${ev.lines.length === 1 ? 'line' : 'lines'}`, tx);
  });
  return { ok: true, key, ...ev };
});

/**
 * 2.88.3 (the owner's decision of 25 Dec 2026, "yes build the first option"): the rows of Claude's proposals that move no money show
 * their evidence on the row, and each row whose evidence the server served is kept as opened by this admin, exactly as Open keeps it:
 * on the proposal (its bank lines, and its slip when one was served, so its own Confirm accepts it) and in approvalOpens with the row's
 * version (approvals.versionOf), so a row that changed afterwards says "changed since you opened it" at Confirm. Only rows of INLINE_KINDS
 * (the stored proposal's kind, never the page's) that wait, need no statement, and whose every bank line is saved and whose slip, when
 * the payment has one, was served ("show slips inline too", the owner, 25 Dec 2026); any other row is refused with why and keeps its own
 * Open. Read in one go, kept in one save, one log line. Stops for time as a decide does (budget.js); signing a slip's link is a call to
 * the file store (waiting, little CPU) and is counted in the row's time.
 */
async function inlineOpen(sid, admin, keys) {
  const list = [...new Set((Array.isArray(keys) ? keys : []).map(String))];
  if (!list.length || !list.every((k) => AP.KEY_RE.test(k))) fail('Not found.');
  if (list.length > AP.RECORDS_MAX) fail(`At most ${AP.RECORDS_MAX} at a time.`);
  const budget = (typeof env.timeBudget === 'function' ? env.timeBudget : timeBudget)();
  const { rows, recs } = await rowFactsAll(sid, list);
  const refused = [], ok = [];
  for (const row of rows) if (!AP.inlineKind(row)) refused.push({ key: row.key, why: `${AP.idOfKey(row.key)} is not shown on its line: open it on its own (tap Open).` }); else ok.push(row);
  // The payments and bank lines of all of them, read in one go.
  const props = ok.map((r) => recs.get(r.key)).filter(Boolean);
  const payNos = [...new Set(props.map((p) => (p.target || {}).payNo).filter((n) => /^P-\d{4,6}$/.test(String(n || ''))))];
  const lineKeys = [...new Set(props.flatMap((p) => AP.needLines(p)).filter((k) => /^L[0-9a-f]{16}$/.test(String(k))))];
  const [paySnaps, lineSnaps] = await Promise.all([
    payNos.length ? db().getAll(...payNos.map((n) => payRef(sid, n))) : [], lineKeys.length ? db().getAll(...lineKeys.map((k) => db().doc(`${S(sid)}/bankLines/${k}`))) : []]);
  const pays = new Map(payNos.map((n, i) => [n, paySnaps[i].data() || null]));
  const lines = new Map(lineKeys.map((k, i) => [k, lineSnaps[i].exists ? lineSnaps[i].data() : null]).filter(([, l]) => l));
  const served = [], remaining = [];
  for (const row of ok) {
    if (!budget.more()) { remaining.push(row.key); continue; }
    const prop = recs.get(row.key), pay = prop ? pays.get((prop.target || {}).payNo) || null : null;
    const why = AP.inlineBlock(row, prop, pay, lines);
    if (why) { refused.push({ key: row.key, why }); continue; }
    // The owner's decision of 25 Dec 2026, "show slips inline too": the slip is served with the row as Open serves it (a link for 10
    // minutes, or its Google Drive link). A payment with a slip whose link could not be made is not shown and nothing is kept for it
    // (2.87.2's rule: a slip that should show and did not).
    let slip = null;
    if (hasSlip(pay)) {
      slip = await slipOf(pay);
      if (!slip) { refused.push({ key: row.key, why: SLIP_FAILED(pay.no) }); budget.row(); continue; }
      if (slip.url) slip.image = !/\.pdf$/i.test(String(pay.file || '')); // a picture shows small on the row; a PDF is a link
    }
    const ev = AP.inlineEvidence(prop, pay, lines);
    // The review of #344: "line" is kept only when the proposal's own line was served, "from" only when the line it is on now was.
    const ch = prop.change || {}, has = (k, from) => !!k && ev.lines.some((l) => l.key === k && !!l.from === from);
    served.push({ key: row.key, no: prop.no, v: AP.versionOf(row.key, prop), ev: { ...ev, slips: slip ? [slip] : [] }, line: has(ch.lineKey, false), from: has(ch.fromKey, true), slip: !!slip });
    budget.row();
  }
  if (!served.length) return { ok: true, rows: [], refused, ...(remaining.length ? { remaining } : {}) };
  // Kept as opened in one save, each checked again as it is now: still waiting, still the version that was shown.
  const kept = [], late = [];
  await db().runTransaction(async (tx) => {
    kept.length = 0; late.length = 0; // a save tried again starts over
    // The review of #344: the bank lines shown are read again in the save; a row whose line is gone meanwhile is not kept.
    const lineKeysNow = [...new Set(served.flatMap((x) => x.ev.lines.map((l) => l.key)))];
    const snaps = await tx.getAll(...served.flatMap((x) => [db().doc(`${S(sid)}/proposals/${x.no}`), openRef(sid, x.key)]), ...lineKeysNow.map((k) => db().doc(`${S(sid)}/bankLines/${k}`)));
    const still = new Set(lineKeysNow.filter((k, i) => snaps[2 * served.length + i].exists));
    const at = new Date();
    served.forEach((x, i) => {
      const cur = snaps[2 * i].data(), open = snaps[2 * i + 1].data() || {};
      if (!cur || !P.WAITING.includes(P.statusNow(cur)) || AP.versionOf(x.key, cur) !== x.v || x.ev.lines.some((l) => !still.has(l.key))) { late.push({ key: x.key, why: `${x.no} changed while it was being shown. Tap Open.` }); return; }
      const mine = Array.isArray(cur.opened) ? cur.opened.slice() : [];
      const j = mine.findIndex((o) => o && String(o.email).toLowerCase() === admin.email);
      mine[j >= 0 ? j : mine.length] = { ...(j >= 0 ? mine[j] : { email: admin.email, name: admin.name }), ...(x.line ? { line: at } : {}), ...(x.from ? { from: at } : {}), ...(x.slip ? { slip: at } : {}), inline: at };
      tx.update(db().doc(`${S(sid)}/proposals/${x.no}`), { opened: mine });
      const was = (Array.isArray(open.opened) ? open.opened : []).filter((o) => o && String(o.email).toLowerCase() !== admin.email);
      was.push({ email: admin.email, name: admin.name, at, slips: x.slip ? 1 : 0, lines: x.ev.lines.length, v: x.v, inline: true });
      tx.set(openRef(sid, x.key), { ...open, key: x.key, opened: was.slice(-OPEN_KEEP) });
      kept.push(x);
    });
    if (kept.length) log(sid, admin, 'Opened in Approvals', `${kept.length} shown on their lines: ${kept.map((x) => `${x.no}${x.slip ? ' (slip)' : ''}`).join(', ')}`, tx);
  });
  refused.push(...late);
  return { ok: true, rows: kept.map((x) => ({ key: x.key, ...x.ev })), refused, ...(remaining.length ? { remaining } : {}) };
}

/* ---------------- deciding several at once ---------------- */

/** A proposal's row from its record. 2.105.0: likely, one Claude is not certain of (decided on its own: approvals.bulkBlock). */
const propFacts = (key, p) => ({ key, group: 'prop', kind: (p && (p.ofKind && p.kind === 'putBack' ? 'putBack' : p.kind)) || '', ...(isLikely(p) ? { likely: true } : {}) });
/** What a row is, from its record (never what the page says): { key, group, kind?, fixKind?, likely? }. */
async function rowFacts(sid, key) {
  const kind = AP.kindOfKey(key), id = AP.idOfKey(key);
  if (kind === 'prop') return propFacts(key, (await db().doc(`${S(sid)}/proposals/${id}`).get()).data());
  if (kind === 'fix') { const f = (await db().doc(`${S(sid)}/fixes/${id}`).get()).data(); return { key, group: 'fix', fixKind: (f && f.kind) || '' }; }
  return { key, group: kind };
}

/**
 * 2.88.2: rowFacts for many keys, with every proposal and fix read in one go. 2.88.3: also the record as read (rec, kept apart from the
 * row so it never goes to the page), for approvals.alreadyDone.
 */
async function rowFactsAll(sid, keys) {
  // 2.88.8: a repair row's record too (a row dropped already is skipped as "already done", approvals.alreadyDone).
  const need = keys.filter((k) => ['prop', 'fix', 'rep'].includes(AP.kindOfKey(k)));
  const snaps = need.length ? await db().getAll(...need.map((k) => db().doc(`${S(sid)}/${RECORD_OF[AP.kindOfKey(k)]}/${AP.idOfKey(k)}`))) : [];
  const got = new Map(need.map((k, i) => [k, snaps[i].data() || null]));
  const rows = keys.map((key) => {
    const kind = AP.kindOfKey(key), x = got.get(key);
    if (kind === 'prop') return propFacts(key, x);
    if (kind === 'fix') return { key, group: 'fix', fixKind: (x && x.kind) || '' };
    return { key, group: kind };
  });
  return { rows, recs: got };
}

/**
 * 2.88.2: why rows were not done, kept for the admin who tried (approvalOpens/{id}.refused, the last 5 admins), with the row's version
 * then, so the inbox shows it on the row while the row is the same (approvals.refusedFresh) and leaves it out of "Tick all" and
 * "Accept all". Only a shortcut for the page: a failed save changes nothing else.
 */
/**
 * 2.88.2 (the owner saw "so many errors" on 25 Dec 2026, and errors/ had none of them: each was a row inside a reply that worked): each
 * reason a row was not done is kept on the problems list as a refusal, one record a reason with its record numbers (never a name:
 * shortWhy, and errlog scrubs it again). At most REFUSAL_GROUPS a call, so one batch cannot fill the hour's allowance.
 */
const REFUSAL_GROUPS = 5;
async function keepInErrors(req, sid, step, bad) {
  const token = (req.auth && req.auth.token) || null;
  for (const g of AP.refusalGroups(bad).slice(0, REFUSAL_GROUPS)) {
    const message = `Approvals ${step}: ${g.ids.length} not done (${g.ids.slice(0, 25).join(', ')}): ${g.why}`;
    await recordIssue(token, 'adminApprovalsDecide', { sid }, new ApiError('failed-precondition', message), { level: 'refusal', kind: 'refused', message, ctx: { screen: 'inbox' } });
  }
}

async function keepRefusals(sid, admin, step, bad) {
  // 2.88.3: every record and every kept row read in one go and saved in one save (2.88.2 read each record twice and saved each row on
  // its own, three round trips a row refused).
  const list = bad.filter((r) => pathOf(r.key));
  if (!list.length) return;
  try {
    const recs = await db().getAll(...list.map((r) => db().doc(pathOf(r.key))));
    // The security review of #343: kept only for a row whose record exists (a made-up key never leaves a document behind).
    const keep = list.map((r, i) => ({ r, rec: recs[i].exists ? recs[i].data() || null : null })).filter((x) => x.rec);
    if (!keep.length) return;
    await db().runTransaction(async (tx) => {
      const cur = await tx.getAll(...keep.map((x) => openRef(sid, x.r.key)));
      const at = new Date();
      keep.forEach(({ r, rec }, i) => {
        const c = cur[i].data() || {};
        const was = (Array.isArray(c.refused) ? c.refused : []).filter((x) => x && String(x.email).toLowerCase() !== admin.email);
        was.push({ email: admin.email, step, why: String(r.error || '').slice(0, 300), at, v: AP.versionOf(r.key, rec) });
        tx.set(openRef(sid, r.key), { ...c, key: r.key, refused: was.slice(-5) });
      });
    });
  } catch (e) { console.error('keepRefusals', e && e.message); }

  function pathOf(key) {
    const kind = AP.kindOfKey(key), id = AP.idOfKey(key), c = RECORD_OF[kind];
    return c && id ? `${S(sid)}/${c}/${id}` : '';
  }
}

/**
 * Where the record a row comes from is. A flag is never read here (only adminclaudeflags.js reads Claude's flags: a flag decides
 * nothing), so a refusal on a flag row is not kept on the row; it is still in the log line and errors/.
 */
const RECORD_OF = { prop: 'proposals', tus: 'payments', tuw: 'payments', undo: 'payments', tie: 'bankLines', rep: 'bankRepairs', fix: 'fixes', ask: 'claudeAsks' };

/** The record a row comes from, read now (for its version, approvals.js versionOf), or null. Flags are never confirmed: null. */
async function recordOf(sid, key) {
  const c = RECORD_OF[AP.kindOfKey(key)];
  return c ? (await db().doc(`${S(sid)}/${c}/${AP.idOfKey(key)}`).get()).data() || null : null;
}

const ok = (key, status, text = '') => ({ key, ok: true, status, ...(text ? { text } : {}) });
const notStep = (key, step) => fail(`${AP.idOfKey(key)}: ${step === 'accept' ? 'there is nothing to accept' : step === 'confirm' ? 'there is nothing to confirm' : step === 'unaccept' ? 'only an accept of one of Claude\'s proposals can be taken back' : 'it cannot be turned down'} here.`);
/** One result of a route that answers { results: [...] } for a list of one; a result that is not ok fails with its own reason. */
const first = (r) => {
  const x = ((r && r.results) || [])[0];
  if (!x) fail('Nothing was done.');
  if (x.ok === false) fail(x.error || 'It could not be done.');
  return x;
};

/** 2.89.0: who confirms what this admin just accepted, in the answer's words. */
const nextOne = (admin) => (isAlone(admin) ? 'you, or a different full admin,' : 'a different full admin');

/** Step A for one row. */
async function acceptOne(req, sid, admin, row) {
  const id = AP.idOfKey(row.key);
  if (row.likely) { // 2.105.0: Claude is not certain, so its slip and bank line are looked at before the accept too, not only before the confirm
    const block = AP.openBlock(row.key, ((await openRef(sid, row.key).get()).data() || {}).opened, admin.email, Date.now(), AP.versionOf(row.key, await recordOf(sid, row.key)));
    if (block) fail(block);
  }
  if (row.group === 'prop') { const x = first(await A.adminProposalDecide(sub(req, { step: 'accept', no: id }))); return ok(row.key, x.status || 'accepted', x.topUpNo ? `top-up ${x.topUpNo} asked` : ''); }
  if (row.group === 'tus') {
    const p = await payOf(sid, id); const s = p && p.topUpSuggest;
    if (!s) fail(`${id} has no top-up suggestion any more.`);
    if (s.hand) fail(`Possible double: ${s.hand} Ask for it on the payment's Top up form, where you say it is not the same money.`);
    const r = await A.adminTopUp(sub(req, { no: id, total: s.total, key: s.key || '', why: s.why || 'Claude suggested it' }));
    return ok(row.key, 'asked', `top-up ${r.payNo} asked: ${nextOne(admin)} confirms it`);
  }
  if (row.group === 'tie') {
    const l = (await db().doc(`${S(sid)}/bankLines/${id}`).get()).data(); const s = l && l.suggest;
    if (!s || s.from) fail('This suggestion is not on the bank line any more.');
    const r = await A.adminTieAsk(sub(req, { ties: [{ keys: s.keys || [id], payNos: s.payNos || [] }], reason: "Claude's suggestion, accepted in Approvals" }));
    if (!r.no) fail(((r.refused || [])[0] || {}).why || 'It could not be asked.');
    await db().doc(`${S(sid)}/fixes/${r.no}`).update({ approvals: true });
    return ok(row.key, 'asked', `${r.no} asked: ${nextOne(admin)} confirms it`);
  }
  if (row.group === 'undo') {
    // Checked as the undo itself will check it (the dry run, nothing saved), then accepted in a save: A only, kept on the suggestion.
    first(await A.adminUndoRobotCopies(sub(req, { nos: [id], dryRun: true }))); // fails with why it cannot be undone now
    await acceptCopy(sid, admin, id); // admindoubles.js: the same accept as To do's (2.89.0)
    return ok(row.key, 'accepted', `${nextOne(admin)} confirms it`);
  }
  return notStep(row.key, 'accept');
}

/** Step A for Claude's repair rows: a super admin asks for every row that is right now, as one fix (adminBankRepair). */
async function acceptRepairs(req, sid, admin, reps) {
  if (!reps.length) return [];
  try {
    const r = await A.adminBankRepair(sub(req, { reason: "Claude's repair suggestions, accepted in Approvals" }));
    if (r.no) await db().doc(`${S(sid)}/fixes/${r.no}`).update({ approvals: true });
    const okIds = new Set((r.okRows || []).map((x) => x.id)), why = new Map([...(r.hand || []), ...(r.gone || [])].map((x) => [x.id, x.why || 'by hand']));
    const out = reps.map((row) => { const id = AP.idOfKey(row.key); return okIds.has(id) ? ok(row.key, 'asked', `${r.no} asked: ${nextOne(admin)} confirms it`) : { key: row.key, ok: false, error: `${id}: ${why.get(id) || 'not right now: put it right by hand'}` }; });
    const also = [...okIds].filter((id) => !reps.some((row) => AP.idOfKey(row.key) === id));
    if (also.length && out.length) out[0].text = `${out[0].text || ''}; asked with the others that are right now: ${also.join(', ')}`;
    return out;
  } catch (e) { return reps.map((row) => ({ key: row.key, ok: false, error: errText(e) })); }
}

/** Step B for one row: it must have been opened by this admin; then the route that decides it. */
async function confirmOne(req, sid, admin, row, bossEmail, ov = null) {
  const id = AP.idOfKey(row.key);
  const rec = await recordOf(sid, row.key);
  // 2.87.2: only a fix asked from here (a tie or the repairs); any other is decided in To do.
  if (row.group === 'fix') { const notHere = AP.inboxFixBlock(rec, id); if (notHere) fail(notHere); }
  // Opened by this admin, in the last 12 hours, as it is now (2.87.2: the same version).
  const opened = (await openRef(sid, row.key).get()).data() || {};
  const notOpened = AP.openBlock(row.key, opened.opened, admin.email, Date.now(), AP.versionOf(row.key, rec));
  if (notOpened) fail(notOpened);
  if (row.group === 'prop') {
    // 2.88.6: with the batch's reason (ov), the proposal's own route decides whether this row needs it (only when the one rule "Claude
    // works for you" stops this super admin) and checks every other rule as for any confirm. ovBatch is set here only, never by a page.
    const x = first(await A.adminProposalDecide({ ...sub(req, { step: 'confirm', no: id, ...(ov ? { override: { why: ov.why, own: ov.own } } : {}) }), ...(ov ? { ovBatch: ov.batch } : {}) }));
    return { ...ok(row.key, x.status || 'confirmed', x.override ? 'confirmed as the super admin Claude works for' : ''), ...(x.override ? { over: true } : {}) };
  }
  // 2.104.0: a top-up with no bank line that a saved statement covers needs a typed reason: it is given on the payment, in To do.
  if (row.group === 'tuw') {
    try { await A.adminDecidePayment(sub(req, { no: id, decision: 'confirmed' })); } catch (e) { if (/this payment has no bank line\./.test(String(e.message))) fail(`${e.message} Do that in To do, on ${id}.`); throw e; }
    return ok(row.key, 'confirmed', 'the top-up is confirmed');
  }
  if (row.group === 'fix') {
    const block = AP.fixConfirmBlock(rec, admin, bossEmail);
    if (block) fail(block);
    // 2.89.0: the one rule only Approvals has (the admin Claude works for), lifted for a super admin who confirms alone: the fix keeps it.
    const aloneVia = isAlone(admin) && !!AP.fixConfirmBlock(rec, { ...admin, alone: false }, bossEmail);
    const r = await adminFixDecide({ ...sub(req, { no: id, decision: 'confirmed' }), ...(aloneVia ? { aloneVia: true } : {}) });
    return ok(row.key, 'done', r && r.result && r.result.refused && r.result.refused.length ? `not made: ${r.result.refused.slice(0, 3).join('; ')}` : '');
  }
  if (row.group === 'undo') {
    const p = await payOf(sid, id);
    const block = AP.undoConfirmBlock(p, admin, bossEmail);
    if (block) fail(block);
    const x = first(await A.adminUndoRobotCopies(sub(req, { nos: [id], expect: { [id]: { step: 'undo', copyOf: p.robotUndo.copyOf, acceptedAt: rules.toMs(p.robotUndo.accepted.at) || 0 } } }))); // 2.89.0: only undone; 2.89.1: as read here
    await log(sid, admin, "Confirmed Claude's undo suggestion", `${id} ${p.bp}: undone as a copy of ${p.robotUndo.copyOf}. Accepted by ${p.robotUndo.accepted.by || 'an admin'}${x.alone ? ` · ${ALONE_WORDS}` : ''}`);
    return ok(row.key, 'undone', (x.owes || []).length ? `owes again: ${x.owes.join(', ')}` : '');
  }
  return notStep(row.key, 'confirm');
}

/**
 * 2.88.9: take back this admin's accept of one of Claude's proposals (back to proposed: any full admin may accept it again). The proposal's
 * own route decides (proposals.unacceptBlock, checked again in its save); a super admin taking back another admin's accept does it on
 * the proposal's card, with a reason. Nothing else has an accept to take back here.
 */
async function unacceptOne(req, row) {
  if (row.group !== 'prop') return notStep(row.key, 'unaccept');
  const x = first(await A.adminProposalDecide(sub(req, { step: 'unaccept', no: AP.idOfKey(row.key) })));
  return ok(row.key, x.status || 'proposed', 'it waits to be accepted again');
}

/**
 * Turn one row down with the reason chip (each route keeps its own words: the chip, and that it came from here). 2.88.8: typed, the
 * reason an admin typed for Claude's bank line repairs (Dismiss), checked once for the call (approvals.dropWhyOf); a repair row is
 * dropped by adminBankRepairDrop, which checks it again with every rule of the drop on Fix the money (open rows only, a person, a reason).
 */
async function rejectOne(req, sid, admin, row, chip, note, typed = '') {
  const id = AP.idOfKey(row.key), why = typed || AP.chipWhy(chip, note);
  if (row.group === 'prop') { await A.adminProposalDecide(sub(req, { step: 'reject', no: id, chip, note: String(note || '') })); return ok(row.key, 'rejected'); }
  if (row.group === 'tus') { await A.adminTopUpDismiss(sub(req, { no: id, why })); return ok(row.key, 'dismissed'); }
  if (row.group === 'tuw') fail(`${id}: turn a top-up down in To do, where you choose the reason the member reads.`);
  if (row.group === 'rep') { await A.adminBankRepairDrop(sub(req, { id, reason: why })); return ok(row.key, 'dropped'); }
  if (row.group === 'undo') { await A.adminRobotUndoDismiss(sub(req, { no: id, note: why })); return ok(row.key, 'dismissed'); }
  if (row.group === 'fix') {
    const notHere = AP.inboxFixBlock((await db().doc(`${S(sid)}/fixes/${id}`).get()).data(), id); // 2.87.2: only a fix asked from here
    if (notHere) fail(notHere);
    await adminFixDecide(sub(req, { no: id, decision: 'rejected', note: why })); return ok(row.key, 'rejected');
  }
  if (row.group === 'flag') { await A.adminFlagDismiss(sub(req, { id, why })); return ok(row.key, 'dismissed'); }
  if (row.group === 'tie') {
    // Claude's tie suggestion taken off its lines (kept as suggestDismissed, with who and why). No tie is made or taken off.
    const l = (await db().doc(`${S(sid)}/bankLines/${id}`).get()).data();
    const keys = (l && l.suggest && l.suggest.keys) || [id];
    await db().runTransaction(async (tx) => {
      const snaps = await tx.getAll(...keys.map((k) => db().doc(`${S(sid)}/bankLines/${k}`)));
      const s = snaps[0].exists ? (snaps[0].data() || {}).suggest : null;
      if (!s || s.from) fail('This suggestion is not on the bank line any more.');
      const at = new Date();
      snaps.forEach((sn, i) => { if (sn.exists && (sn.data() || {}).suggest) tx.update(db().doc(`${S(sid)}/bankLines/${keys[i]}`), { suggest: null, suggestDismissed: { ...sn.data().suggest, dismissedBy: admin.name, chip, at } }); });
      log(sid, admin, "Claude's tie suggestion dismissed", `bank line ${id.slice(0, 7)} to ${(s.payNos || []).join(', ')}: ${AP.CHIPS[chip]}`, tx);
    });
    return ok(row.key, 'dismissed');
  }
  if (row.group === 'ask') {
    await db().runTransaction(async (tx) => {
      const a = (await tx.get(askRef(sid, id))).data();
      if (!a || a.status !== 'cannot') fail(`${id} is not waiting to be looked at.`);
      tx.update(askRef(sid, id), { status: 'seen', seen: { by: admin.name, byEmail: admin.email, at: new Date(), chip } });
      log(sid, admin, "Claude's answer looked at", `${id}: ${a.ref}`, tx);
    });
    return ok(row.key, 'dismissed');
  }
  return notStep(row.key, 'reject');
}

/**
 * Full admins (people): { step: 'accept' | 'confirm' | 'reject' | 'unaccept', keys, chip?, note? } -> { results: [{ key, ok, status, text? } or { key,
 * ok: false, error, harmless?, already? }], done (how many), doneKeys, notDone (keys), stoppedForTime?, remaining? (keys) }. Each row on
 * its own: one that cannot be done says why and the others go on. The limits are checked first (approvals.js bulkBlock: at most 10 that
 * change money in one Confirm, 25 in all).
 * 2.88.3 (25 Dec 2026, "CPU Time exceeded" after 23 of 25): the rows are done one at a time and after each the time budget (budget.js)
 * says whether one more fits; when it does not, the call stops there and answers stoppedForTime with the keys it did not reach
 * (remaining), which the page sends in its next call. A row whose step is already done is skipped at once (approvals.alreadyDone).
 */
export const adminApprovalsDecide = onCall(async (req) => {
  const { sid, step, keys, chip, note, ov: ovSent, why: whySent } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true }); // never Claude (the robot): it can never send ov either
  const list = (Array.isArray(keys) ? keys : []).map(String);
  if (!list.every((k) => AP.KEY_RE.test(k))) fail('Not found.');
  // 2.88.8: a typed reason (Dismiss on Claude's bank line repairs) goes with Turn down of repair rows only, and is the drop's own reason
  // (3 to 160 letters, never 9 or more digits in a row). Without it, Turn down needs a chip as before.
  const typed = whySent == null ? '' : dropWhy(step, list, whySent);
  if (step === 'reject' && !typed && !(chip in AP.CHIPS)) fail('Choose why: Wrong record, Already fixed or Not sure.');
  if (step === 'reject' && AP.noteBlock(note)) fail(AP.noteBlock(note)); // 2.87.2: never a cellphone, ID or account number in a note
  // The security review of #343: the list is capped before anything is read (bulkBlock checks the rows again with what they change).
  if (list.length > Math.max(AP.STEP_MAX, AP.RECORDS_MAX)) fail(`At most ${Math.max(AP.STEP_MAX, AP.RECORDS_MAX)} at a time. Untick some and tap again for the rest.`);
  // 2.88.6 (the owner's decision of 25 Dec 2026, "yes build the batch confirm with one reason"): one reason and one tick for the rows a
  // super admin Claude works for can confirm only that way. Checked once here (proposals.js overrideBlock); a reason that is too short
  // or a missing tick refuses only the rows that need it, and the others go through. The page sends back the batch's id with the rest.
  const ov = isAlone(admin) ? null : await overrideOf(sid, step, ovSent, admin, list.length); // 2.89.0: while the setting is on it is the reason
  // 2.88.3: started before anything is read. env.timeBudget: the unit tests give a budget with their own clock.
  const budget = (typeof env.timeBudget === 'function' ? env.timeBudget : timeBudget)();
  const { rows, recs } = await rowFactsAll(sid, list); // 2.88.2: one read for all of them (was one read a row)
  const block = AP.bulkBlock(step, rows);
  if (block) fail(block);
  const boss = await robotFor(sid), bossEmail = String((boss && boss.email) || '').toLowerCase();
  const results = [], remaining = [];
  if (step === 'accept') results.push(...await acceptRepairs(req, sid, admin, rows.filter((r) => r.group === 'rep')));
  for (const row of rows.filter((r) => !(step === 'accept' && r.group === 'rep'))) {
    // 2.88.3: one more row only while it fits in the time budget; the rest go back to the page, which sends them next.
    if (!budget.more()) { remaining.push(row.key); continue; }
    const already = AP.alreadyDone(step, row, recs.get(row.key), admin);
    if (already) { results.push({ key: row.key, ok: false, already: true, harmless: true, error: already }); continue; }
    try {
      results.push(step === 'accept' ? await acceptOne(req, sid, admin, row) : step === 'confirm' ? await confirmOne(req, sid, admin, row, bossEmail, ov && ov.ok ? ov : null)
        : step === 'unaccept' ? await unacceptOne(req, row) : await rejectOne(req, sid, admin, row, chip, note, typed));
    } catch (e) { results.push({ key: row.key, ok: false, error: ov && ov.bad && BOSS_RULE.test(errText(e)) ? `${AP.idOfKey(row.key)}: ${ov.bad}` : errText(e) }); }
    budget.row();
  }
  // 2.88.2: a row not done because it is already done or waits for another admin is marked harmless (shown neutral on the page).
  for (const r of results) if (!r.ok && AP.harmless(r.error)) r.harmless = true;
  const done = results.filter((r) => r.ok), bad = results.filter((r) => !r.ok && !r.already), already = results.filter((r) => r.already);
  // 2.87.2: every admin's kept count is read again at once (one decision changes what waits for the others too).
  await clearedRef(sid).set({ at: new Date() }).catch(() => {});
  // 2.88.3: a row already done is neither a refusal nor a problem: only the others are kept on the row and in errors/.
  await keepRefusals(sid, admin, step, bad); // 2.88.2: the row says why the next time the inbox is read
  await keepInErrors(req, sid, step, bad);
  const word = { accept: 'accepted', confirm: 'confirmed', reject: 'turned down', unaccept: 'taken back' }[step];
  // 2.88.2: why each was not done is in the log line too (record numbers and the reason's first sentence; never an admin's name).
  // 2.88.6: the batch confirmed with one reason has one more line, its Q numbers only (each row has its own line with the reason).
  const over = done.filter((r) => r.over).map((r) => AP.idOfKey(r.key));
  if (over.length) await log(sid, admin, P.overrideAction(admin.name), P.batchLogText(ov.batch, over));
  await log(sid, admin, 'Approvals', `${done.length} of ${results.length} ${word}${done.length ? `: ${done.map((r) => AP.idOfKey(r.key)).slice(0, 25).join(', ')}` : ''}${already.length ? ` · already done: ${already.map((r) => AP.idOfKey(r.key)).slice(0, 25).join(', ')}` : ''}${bad.length ? ` · ${AP.refusalText(bad)}` : ''}${remaining.length ? ` · ${remaining.length} left for the next call (time)` : ''}`);
  // 2.100.0: the cash deposit fees of ties just made, once for the call and only with plenty of time left; else the night adds them.
  if (step === 'confirm' && !remaining.length && done.some((r) => AP.kindOfKey(r.key) === 'fix') && budget.spent().cpu < CPU_BUDGET_MS / 2) await cashFeeSync(sid);
  return { ok: true, results, done: done.length, doneKeys: done.map((r) => r.key), notDone: [...already, ...bad].map((r) => r.key),
    ...(remaining.length ? { stoppedForTime: true, remaining } : {}), ...(ov && ov.ok ? { batch: ov.batch } : {}) };
});

/** 2.88.8: the typed reason for dropping Claude's bank line repairs from the inbox, checked once for the call: the reason, or it fails. */
function dropWhy(step, keys, sent) {
  if (step !== 'reject' || !keys.length || !keys.every((k) => AP.kindOfKey(k) === 'rep')) fail('A typed reason goes with dropping bank line repairs only. Untick the other rows.');
  const w = AP.dropWhyOf(sent);
  if (w.error) fail(w.error);
  return w.why;
}

/** The refusal of the one rule a super admin's override lifts (proposals.js confirmBlock): with a bad reason, the reason's words say why. */
const BOSS_RULE = /^Claude works for you, so you can accept its proposals but never confirm them\./;
/**
 * 2.88.6: the batch's reason as sent: null (none sent), { ok: true, why, own, batch } (overrideBlock passed once, for the whole call) or
 * { ok: false, bad } (why it did not: only the rows that need it are refused). Confirm only; at most OVERRIDE_BATCH_MAX rows.
 * 2.88.7 (the security review of #347): the id the page sends back with the rest is kept only when this server issued it to this admin
 * in this society less than 15 minutes ago (proposals.js batchIssued, signed with the server's signing key); otherwise a new one.
 */
async function overrideOf(sid, step, sent, admin, n) {
  if (sent == null) return null;
  if (step !== 'confirm') fail('A reason as the admin Claude works for goes with Confirm only.');
  if (n > P.OVERRIDE_BATCH_MAX) fail(`At most ${P.OVERRIDE_BATCH_MAX} at a time as the admin Claude works for. Untick some and tap again for the rest.`);
  const o = { why: String((sent && sent.why) || '').replace(/\s+/g, ' ').trim().slice(0, 160), own: !!sent && sent.own === true };
  // As a turn-down note (2.87.2): the reason goes in the log on every row, so never a cellphone, ID or account number in it (2.88.7:
  // overrideBlock checks that itself, the same on every route).
  const bad = P.overrideBlock(admin, o);
  if (bad) return { ok: false, bad };
  const key = await batchKey();
  const kept = await P.batchIssued(sent && sent.batch, key, sid, admin.email);
  return { ok: true, ...o, batch: kept ? String(sent.batch) : await P.newBatchId(key, sid, admin.email) };
}
/** The server's signing key (the vault's member_session_key, which also signs sessions; the batch's own "ovbatch|" text keeps the two
 * apart). Without it no sent id is kept: each call gets a new one. */
async function batchKey() {
  try { return String((env.secret && (await env.secret('member_session_key'))) || ''); } catch { return ''; }
}

/* ---------------- "Ask Claude to fix this" ---------------- */

/**
 * Full admins (people): { what: 'payment', no } or { what: 'line', key }, note? -> { ok, no }. One open ask a payment or bank line; at most
 * 50 open. Never about the admin's own membership. Claude reads it on its next run and answers with a proposal or a flag, or why it cannot.
 */
export const adminClaudeAsk = onCall(async (req) => {
  const { sid, ...data } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  const c = AP.cleanAsk(data);
  if (c.error) fail(c.error);
  let bp = '';
  if (c.what === 'payment') {
    const p = await payOf(sid, c.ref);
    if (!p) fail('Payment not found.');
    bp = String(p.bp || '');
    notOwnBp(admin, bp, 'its payments', 'ask Claude about');
  } else if (!(await lineOf(sid, c.ref))) fail('This bank line is not saved. Save the statement first.');
  const no = await nextNo(sid, 'nextAsk', 'A-');
  await db().runTransaction(async (tx) => {
    const ix = (await tx.get(askIndexRef(sid))).data() || {};
    const open = { ...(ix.open || {}) };
    if (open[c.ref]) fail(`Claude was already asked about this (${open[c.ref]}). Its answer comes in Approvals.`);
    if (Object.keys(open).length >= AP.ASK_OPEN_MAX) fail(`${AP.ASK_OPEN_MAX} asks are already waiting for Claude. Wait for its next run.`);
    open[c.ref] = no;
    tx.set(askIndexRef(sid), { ...ix, open });
    tx.create(askRef(sid, no), { no, what: c.what, ref: c.ref, ...(bp ? { bp } : {}), note: c.note, status: 'open', askedBy: admin.name, askedByEmail: admin.email, at: new Date() });
    log(sid, admin, 'Asked Claude to fix this', `${no}: ${c.what === 'payment' ? c.ref : `bank line ${c.ref.slice(0, 7)}`}${bp ? ` ${bp}` : ''}. Claude answers with a proposal or says why it cannot`, tx);
  });
  return { ok: true, no };
});

/** What Claude reads of an ask: numbers, and the admin's short note (never who asked). */
const askShown = (a, robot) => ({ no: a.no, what: a.what, ref: a.ref, bp: a.bp || '', note: a.note || '', status: a.status, at: rules.toMs(a.at) || null,
  ...(a.answer ? { answer: { by: a.answer.by, ref: a.answer.ref || '', why: a.answer.why || '' } } : {}), ...(robot ? {} : { askedBy: a.askedBy || '' }) });

/**
 * Full admins and Claude: op 'list' (default) -> { asks: open ones (and, for admins, those answered in the last 14 days) }. Claude (the robot)
 * only: op 'answer', { no, by: 'proposal' | 'flag' | 'cannot', ref?: Q-… | F-…, why?: one of approvals.CANNOT } marks one answered. Nothing
 * else changes: Claude makes its proposal or flag with adminProposalAdd or adminFlagAdd, where every rule of those applies.
 */
export const adminClaudeAsks = onCall(async (req) => {
  const { sid, op, no, by, ref, why } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true, robot: true });
  if (op === 'answer') {
    if (!admin.robot) fail('Only Claude answers an ask. Look at its answer in Approvals.');
    if (!/^A-\d{4,6}$/.test(String(no || ''))) fail('Ask not found.');
    const ask = (await askRef(sid, no).get()).data();
    let found = null;
    if (by === 'proposal' && /^Q-\d{4,6}$/.test(String(ref || ''))) found = (await db().doc(`${S(sid)}/proposals/${ref}`).get()).data() || null;
    // Flags are read through their own call (adminclaudeflags.js serves them); only Claude leaves one, so each is Claude's.
    if (by === 'flag' && /^F-\d{4,6}$/.test(String(ref || ''))) { const f = ((await A.adminClaudeFlags(sub(req, { dismissed: true }))).flags || []).find((x) => x.id === ref); found = f ? { ...f, robot: true } : null; }
    const bad = AP.answerBlock(ask, { by, ref, why }, found);
    if (bad) fail(bad);
    await db().runTransaction(async (tx) => {
      const [cur, ixs] = await Promise.all([tx.get(askRef(sid, no)), tx.get(askIndexRef(sid))]);
      const a = cur.data();
      if (!a || a.status !== 'open') fail(`${no} was already answered.`);
      const ix = ixs.data() || {}, open = { ...(ix.open || {}) };
      if (open[a.ref] === no) delete open[a.ref];
      tx.set(askIndexRef(sid), { ...ix, open });
      tx.update(askRef(sid, no), { status: by === 'cannot' ? 'cannot' : 'answered', answer: { by, ...(ref && by !== 'cannot' ? { ref } : {}), ...(by === 'cannot' ? { why } : {}), at: new Date() } });
      log(sid, admin, 'Claude answered an ask', `${no} ${a.ref}: ${by === 'cannot' ? `cannot (${why})` : `${by} ${ref}`}`, tx);
    });
    return { ok: true, no, status: by === 'cannot' ? 'cannot' : 'answered' };
  }
  const col = db().collection(`${S(sid)}/claudeAsks`);
  const [open, recent] = await Promise.all([col.where('status', '==', 'open').limit(200).get(), admin.robot ? { docs: [] } : col.where('at', '>=', new Date(Date.now() - 14 * DAY)).limit(500).get()]);
  const byNo = new Map();
  for (const d of [...recent.docs, ...open.docs]) { const a = d.data(); if (a && a.no) byNo.set(a.no, a); }
  return { ok: true, asks: [...byNo.values()].sort((a, b) => (a.no < b.no ? -1 : 1)).map((a) => askShown(a, !!admin.robot)) };
});

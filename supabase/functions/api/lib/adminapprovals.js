// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.87.0, "One approvals inbox" (the rules are in approvals.js). To do > Approvals, full admins only:
//   adminApprovals        the inbox: everything Claude left for a person to decide, one line each, grouped by kind with counts (only
//                         reads; op 'count' for To do's line). Claude's proposals come from adminProposals itself, so the page shows
//                         exactly what that page would (this admin's own "may accept" and "may confirm").
//   adminApprovalOpen     expand one row: its slip (a link for 10 minutes) and its bank line's facts, served to this admin only and
//                         logged. It is kept that this admin opened it (approvalOpens/{id}); for a proposal, adminProposalOpen keeps it on
//                         the proposal too, exactly as on its card. Confirm in the inbox needs it.
//   adminApprovalsDecide  { step: 'accept' | 'confirm' | 'reject', keys, chip, note }: each ticked row is sent, one by one, to the route that
//                         already decides it (Claude's proposals, a top-up, a tie, the repairs, a fix, a flag), with every rule of that
//                         route checked there again: A is never B, the recorder is never B, the admin Claude works for is never B (a
//                         super admin's 2.85.2 override is one at a time, on the proposal's own card), never their own membership, the
//                         caps, the switch. The answer says which went through and why the others did not.
//   adminClaudeAsk        "Ask Claude to fix this" on a payment or a bank line (full admins): kept as claudeAsks/{A-…} (never read from a
//                         browser), for Claude to read on its next run.
//   adminClaudeAsks       full admins and Claude: the asks (only reads); Claude (the robot) only: op 'answer' marks one answered with the
//                         proposal or flag it made, or why it cannot. Claude never acts on an ask beyond proposing.
// Two things that had one admin before go through two here: Claude's undo suggestions (accepted, then a different full admin confirms;
// undoing by hand in To do stays one full admin, as since 2.34.0) and nothing else changes in those routes. Never Claude (asAdmin refuses
// the robot on every call but adminClaudeAsks), never a view as a member (app.js refuses every change in a view).
import { onCall, fail, db, env } from './core.js';
import { asAdmin, log, nextNo, notOwnBp } from './adminauth.js';
import * as rules from './rules.js';
import * as ledger from './ledger.js';
import * as AP from './approvals.js';
import * as A from './admin.js';
import { adminFixDecide, approveBlock } from './fixes.js';
import { robotFor } from './robot.js';
import { hasSlip } from './topup.js';
import { topUpFacts } from './admintopup.js';
import { rand } from './fmt.js';

const S = (sid) => `societies/${sid}`;
const c2 = (n) => Math.round(Number(n || 0) * 100) / 100;
const DAY = 864e5;
const payRef = (sid, no) => db().doc(`${S(sid)}/payments/${no}`);
const openRef = (sid, key) => db().doc(`${S(sid)}/approvalOpens/${AP.openId(key)}`);
const askRef = (sid, no) => db().doc(`${S(sid)}/claudeAsks/${no}`);
const askIndexRef = (sid) => db().doc(`${S(sid)}/private/claudeAsks`);
/** Another route, as this same admin (their sign-in, so every rule of that route applies to them). */
const sub = (req, data) => ({ ...req, data: { sid: (req.data || {}).sid, ...data } });
const errText = (e) => String((e && e.message) || e).slice(0, 300);
/** The fields of a confirmed payment the inbox needs (a top-up suggestion, an undo suggestion and who recorded it). */
const PAY_FIELDS = ['no', 'bp', 'amount', 'status', 'paidOn', 'file', 'driveUrl', 'archived', 'recordedBy', 'proofAddedByEmail', 'restored', 'topUpSuggest', 'topUpOpen', 'robotUndo'];
/** Fixes the inbox sends (fixes.js kinds), marked approvals: true so the second admin finds them here too (and in To do as before). */
const INBOX_FIXES = ['tieLines', 'bankRepair'];
const OPEN_KEEP = 20, SLIPS_MAX = 4, LINES_MAX = 4;

/* ---------------- the inbox ---------------- */

/** Everything waiting for a person, as rows (approvals.js), with whether this admin opened each one. */
async function collect(req, sid, admin) {
  const col = (c) => db().collection(`${S(sid)}/${c}`);
  const [props, confirmed, toCheck, lines, ties, deps, repairs, flags, fixes, asks, boss] = await Promise.all([
    A.adminProposals(sub(req, {})).catch((e) => ({ list: [], kinds: [], error: errText(e) })),
    ledger.allData(ledger.only(col('payments').where('status', '==', 'confirmed'), PAY_FIELDS), 'no', 'payments'),
    col('payments').where('status', '==', 'to-check').limit(1000).get().then((x) => x.docs.map((d) => d.data())),
    ledger.allData(ledger.only(col('bankLines'), ['key', 'd', 'in', 'suggest']), 'key', 'bank lines'),
    ledger.allData(ledger.only(col('statementLines'), ['key']), 'key', 'statement lines'),
    ledger.allData(ledger.only(col('deposits'), ['id', 'lineKey', 'status']), 'id', 'deposits'),
    col('bankRepairs').where('status', '==', 'open').limit(500).get().then((x) => x.docs.map((d) => ({ id: d.id, ...d.data() }))),
    A.adminClaudeFlags(sub(req, {})).catch(() => ({ flags: [] })),
    col('fixes').where('status', 'in', ['to-check', 'running']).limit(500).get().then((x) => x.docs.map((d) => d.data())),
    col('claudeAsks').where('status', '==', 'cannot').limit(200).get().then((x) => x.docs.map((d) => d.data())),
    robotFor(sid),
  ]);
  const bossEmail = String((boss && boss.email) || '').toLowerCase();
  const rows = [];
  // Claude's proposals: as adminProposals worked them out for this admin. A kind switched off is frozen (a put-back a person asked is not).
  const off = new Set((props.kinds || []).filter((k) => !k.on).map((k) => k.kind));
  for (const p of (props.list || []).filter((x) => ['proposed', 'accepted'].includes(x.statusNow))) {
    const r = AP.propRow(p);
    if ((off.has(p.kind) || props.on === false) && p.kind !== 'putBack') { const why = "Claude's proposals of this kind are switched off: waiting ones are frozen."; if (r.next === 'accept') r.mayAccept = why; else r.mayConfirm = why; }
    rows.push(r);
  }
  for (const p of confirmed.filter((x) => x.topUpSuggest && !x.topUpOpen)) rows.push(AP.topUpSuggestRow(p, admin));
  for (const p of toCheck.filter((x) => x.topUpOf && x.topUp && (x.topUp.suggestedBy || x.topUp.proposal))) {
    const own = admin.bp && String(admin.bp).toUpperCase() === String(p.bp).toUpperCase() ? `${p.no} is about your own membership. A different admin must confirm it.` : '';
    rows.push(AP.topUpWaitRow(p, own || rules.confirmBlock(admin.email, p, null) || rules.proposalTopUpBlock(admin.email, p, null) || 'yes'));
  }
  // Claude's tie suggestions (not the money check's, marked from 'check'), while every line of it is still free and no tie fix waits for it.
  const busy = new Set([...ties.map((t) => t.key), ...deps.filter((d) => d.lineKey && d.status !== 'deleted').map((d) => d.lineKey)]);
  const asked = new Set(fixes.filter((f) => f.kind === 'tieLines').flatMap((f) => ((f.data || {}).ties || []).flatMap((t) => t.keys || [])));
  const bpOf = new Map(confirmed.map((p) => [p.no, p.bp]));
  for (const l of lines.filter((x) => x.suggest && !x.suggest.from && (x.suggest.payNos || []).length && (x.suggest.keys || [x.key])[0] === x.key)) {
    const keys = l.suggest.keys || [l.key];
    if (keys.some((k) => busy.has(k) || asked.has(k))) continue;
    rows.push(AP.tieSuggestRow(l, [...new Set(l.suggest.payNos.map((n) => bpOf.get(n)).filter(Boolean))], admin));
  }
  // Claude's repairs: the open rows, while no repair fix waits (then the fix is the row to confirm).
  if (!fixes.some((f) => f.kind === 'bankRepair')) for (const r of repairs) rows.push(AP.repairRow(r, admin));
  for (const p of confirmed.filter((x) => x.robotUndo && x.robotUndo.copyOf && !x.robotUndo.dismissed && !x.restored)) rows.push(AP.undoRow(p, admin, bossEmail));
  for (const f of fixes.filter((x) => x.approvals && INBOX_FIXES.includes(x.kind))) {
    const own = admin.bp && [f.bp, ...(f.bps || [])].filter(Boolean).map((b) => String(b).toUpperCase()).includes(String(admin.bp).toUpperCase()) ? 'It is about your own membership. A different admin must approve it.' : '';
    rows.push(AP.fixRow(f, approveBlock(f, admin) || own || AP.fixConfirmBlock(f, admin, bossEmail)));
  }
  for (const f of (flags.flags || []).filter((x) => x.status === 'open')) rows.push(AP.flagRow(f));
  for (const a of asks) rows.push(AP.askRow(a));
  for (const r of rows) r.changes = AP.changesOf(r); // the Confirm limits: 10 that change money, 25 in all
  // Whether this admin opened each row (the server's record): a proposal's own record is used for it as well.
  const snaps = rows.length ? await db().getAll(...rows.map((r) => openRef(sid, r.key))) : [];
  snaps.forEach((s, i) => { const o = s.exists ? (s.data() || {}).opened : []; rows[i].opened = AP.openedFresh(o, admin.email); });
  return { rows, proposalsError: props.error || '' };
}

/** Full admins (people): { op?: 'count' } -> { groups, rows, counts, limits, chips } (or { counts } for To do's line). Only reads. */
export const adminApprovals = onCall(async (req) => {
  const { sid, op } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  const { rows, proposalsError } = await collect(req, sid, admin);
  const counts = AP.countsOf(rows);
  if (op === 'count') return { ok: true, counts };
  return { ok: true, groups: AP.groupRows(rows), rows, counts, super: !!admin.super, chips: AP.CHIPS, ...(proposalsError ? { proposalsError } : {}),
    limits: { money: AP.MONEY_MAX, records: AP.RECORDS_MAX, step: AP.STEP_MAX, openHours: AP.OPEN_HOURS } };
});

/* ---------------- expanding one row: its evidence ---------------- */

/** A slip to open: a link for 10 minutes (or the Google Drive link of a slip moved there, 2.66.0), or null. */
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

/**
 * What expanding a row shows: { slips: [{ payNo, url | drive }], lines: [{ key, d, in, bal, desc }], facts: [[label, value]] }. A proposal is
 * opened through adminProposalOpen (kept on the proposal as on its card); everything else is read here.
 */
async function evidence(req, sid, key) {
  const kind = AP.kindOfKey(key), id = AP.idOfKey(key);
  const out = { slips: [], lines: [], facts: [] };
  const slips = async (nos) => { for (const n of [...new Set(nos)].filter(Boolean).slice(0, SLIPS_MAX)) { const s = await slipOf(await payOf(sid, n)); if (s) out.slips.push(s); } };
  const lines = async (keys) => { for (const k of [...new Set(keys)].filter(Boolean).slice(0, LINES_MAX)) { const l = await lineOf(sid, k); if (l) out.lines.push(l); } };
  /** A proposal's own opening (adminProposalOpen keeps it on the proposal; B's Confirm there needs it). */
  const viaProposal = async (no) => {
    const prop = (await db().doc(`${S(sid)}/proposals/${no}`).get()).data();
    if (!prop) fail('Proposal not found.');
    const pay = await payOf(sid, (prop.target || {}).payNo);
    if (hasSlip(pay)) { const r = await A.adminProposalOpen(sub(req, { no, what: 'slip' })); out.slips.push({ payNo: pay.no, ...(r.url ? { url: r.url } : { drive: r.drive }) }); }
    try { const r = await A.adminProposalOpen(sub(req, { no, what: 'line' })); if (r.line) out.lines.push(r.line); } catch (e) { out.facts.push(['Bank line', errText(e)]); }
    // 2.86.0 (moveToLine): the line it is on now is opened too, as on its card (B's Confirm needs both).
    if ((prop.change || {}).fromKey) {
      try { const r = await A.adminProposalOpen(sub(req, { no, what: 'from' })); if (r.line) { out.lines.push(r.line); out.facts.push(['Now on bank line', `${r.line.d} ${rand(r.line.in)}`]); } } catch (e) { out.facts.push(['Bank line it is on now', errText(e)]); }
    }
    out.facts.push(['Why', String(prop.reason || '')]);
  };
  if (kind === 'prop') await viaProposal(id);
  else if (kind === 'tus') {
    const p = await payOf(sid, id); if (!p || !p.topUpSuggest) fail(`${id} has no top-up suggestion any more.`);
    await slips([id]); await lines(p.topUpSuggest.key ? [p.topUpSuggest.key] : await tiedKeys(sid, id));
    out.facts.push(['Recorded as', rand(p.amount)], ['Claude suggests', `${rand(p.topUpSuggest.total)} (${rand(p.topUpSuggest.diff)} more)`]);
  } else if (kind === 'tuw') {
    const p = await payOf(sid, id); if (!p || !p.topUpOf) fail(`${id} is not a top-up.`);
    const t = p.topUp || {};
    if (t.proposal) await viaProposal(t.proposal);
    else { await slips([p.topUpOf]); await lines(t.key ? [t.key] : await tiedKeys(sid, p.topUpOf)); }
  } else if (kind === 'tie') {
    const l = (await db().doc(`${S(sid)}/bankLines/${id}`).get()).data();
    if (!l || !l.suggest) fail('This suggestion is not on the bank line any more.');
    await lines(l.suggest.keys || [id]); await slips(l.suggest.payNos || []);
  } else if (kind === 'rep') {
    const r = (await db().doc(`${S(sid)}/bankRepairs/${id}`).get()).data();
    if (!r) fail('Row not found.');
    if (r.kind === 'move') { await lines([r.lineKey]); await slips([r.fromPayNo, r.toPayNo]); } else await slips([r.payNo, r.sameAs]);
    out.facts.push(['Claude says', String(r.evidence || '')]);
  } else if (kind === 'undo') {
    const p = await payOf(sid, id); if (!p || !p.robotUndo) fail(`${id} has no undo suggestion any more.`);
    await slips([id, p.robotUndo.copyOf]); await lines(await tiedKeys(sid, id));
    const l = p.robotUndo.line || {};
    out.facts.push(['Bank line (Claude read)', `${l.date || ''} ${rand(c2(l.amount))}, balance ${rand(c2(l.bal))}`], ['Copy of', String(p.robotUndo.copyOf || '')]);
  } else if (kind === 'fix') {
    const f = (await db().doc(`${S(sid)}/fixes/${id}`).get()).data();
    if (!f) fail('Fix not found.');
    if (f.kind === 'tieLines') { const ts = (f.data || {}).ties || []; await lines(ts.flatMap((t) => t.keys || [])); await slips(ts.flatMap((t) => t.payNos || [])); }
    out.facts.push(['What', String(f.summary || '')], ['Asked by', `${f.askedBy || ''}: ${f.reason || ''}`]);
    if (f.kind === 'bankRepair') out.facts.push(['Rows', ((f.data || {}).items || []).map((x) => String(x).split('|')[0]).join(', ')]);
  } else if (kind === 'flag') {
    const all = (await A.adminClaudeFlags(sub(req, { dismissed: true }))).flags || [];
    const f = all.find((x) => x.id === id); if (!f) fail('Flag not found.');
    const t = f.target || {};
    await slips([t.no, ...String(t.pair || '').split('+')].filter((n) => /^P-/.test(String(n)))); await lines([t.lineKey]);
    out.facts.push(['Claude says', String(f.reason || '')]);
  } else if (kind === 'ask') {
    const a = (await askRef(sid, id).get()).data(); if (!a) fail('Ask not found.');
    if (a.what === 'payment') { await slips([a.ref]); await lines(await tiedKeys(sid, a.ref)); } else await lines([a.ref]);
    out.facts.push(['Claude says', AP.CANNOT[(a.answer || {}).why] || '']);
  }
  out.facts = out.facts.filter(([, v]) => String(v || '').trim());
  return out;
}

/** Full admins (people): { key } -> { slips, lines, facts }. Kept as opened by this admin and logged (numbers only). */
export const adminApprovalOpen = onCall(async (req) => {
  const { sid, key } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  if (!AP.KEY_RE.test(String(key || ''))) fail('Not found.');
  const ev = await evidence(req, sid, String(key));
  await db().runTransaction(async (tx) => {
    const cur = (await tx.get(openRef(sid, key))).data() || {};
    const list = (Array.isArray(cur.opened) ? cur.opened : []).filter((o) => o && String(o.email).toLowerCase() !== admin.email);
    list.push({ email: admin.email, name: admin.name, at: new Date(), slips: ev.slips.length, lines: ev.lines.length });
    tx.set(openRef(sid, key), { key, opened: list.slice(-OPEN_KEEP) });
    log(sid, admin, 'Opened in Approvals', `${key}: ${ev.slips.length} ${ev.slips.length === 1 ? 'slip' : 'slips'} (${ev.slips.map((s) => s.payNo).join(', ') || 'none'}), ${ev.lines.length} bank ${ev.lines.length === 1 ? 'line' : 'lines'}`, tx);
  });
  return { ok: true, key, ...ev };
});

/* ---------------- deciding several at once ---------------- */

/** What a row is, from its record (never what the page says): { key, group, kind?, fixKind? }. */
async function rowFacts(sid, key) {
  const kind = AP.kindOfKey(key), id = AP.idOfKey(key);
  if (kind === 'prop') { const p = (await db().doc(`${S(sid)}/proposals/${id}`).get()).data(); return { key, group: 'prop', kind: (p && (p.ofKind && p.kind === 'putBack' ? 'putBack' : p.kind)) || '' }; }
  if (kind === 'fix') { const f = (await db().doc(`${S(sid)}/fixes/${id}`).get()).data(); return { key, group: 'fix', fixKind: (f && f.kind) || '' }; }
  return { key, group: kind };
}

const ok = (key, status, text = '') => ({ key, ok: true, status, ...(text ? { text } : {}) });
const notStep = (key, step) => fail(`${AP.idOfKey(key)}: ${step === 'accept' ? 'there is nothing to accept' : step === 'confirm' ? 'there is nothing to confirm' : 'it cannot be turned down'} here.`);
/** One result of a route that answers { results: [...] } for a list of one; a result that is not ok fails with its own reason. */
const first = (r) => {
  const x = ((r && r.results) || [])[0];
  if (!x) fail('Nothing was done.');
  if (x.ok === false) fail(x.error || 'It could not be done.');
  return x;
};

/** Step A for one row. */
async function acceptOne(req, sid, admin, row) {
  const id = AP.idOfKey(row.key);
  if (row.group === 'prop') { const x = first(await A.adminProposalDecide(sub(req, { step: 'accept', no: id }))); return ok(row.key, x.status || 'accepted', x.topUpNo ? `top-up ${x.topUpNo} asked` : ''); }
  if (row.group === 'tus') {
    const p = await payOf(sid, id); const s = p && p.topUpSuggest;
    if (!s) fail(`${id} has no top-up suggestion any more.`);
    if (s.hand) fail(`Possible double: ${s.hand} Ask for it on the payment's Top up form, where you say it is not the same money.`);
    const r = await A.adminTopUp(sub(req, { no: id, total: s.total, key: s.key || '', why: s.why || 'Claude suggested it' }));
    return ok(row.key, 'asked', `top-up ${r.payNo} asked: a different full admin confirms it`);
  }
  if (row.group === 'tie') {
    const l = (await db().doc(`${S(sid)}/bankLines/${id}`).get()).data(); const s = l && l.suggest;
    if (!s || s.from) fail('This suggestion is not on the bank line any more.');
    const r = await A.adminTieAsk(sub(req, { ties: [{ keys: s.keys || [id], payNos: s.payNos || [] }], reason: "Claude's suggestion, accepted in Approvals" }));
    if (!r.no) fail(((r.refused || [])[0] || {}).why || 'It could not be asked.');
    await db().doc(`${S(sid)}/fixes/${r.no}`).update({ approvals: true });
    return ok(row.key, 'asked', `${r.no} asked: a different full admin confirms it`);
  }
  if (row.group === 'undo') {
    // Checked as the undo itself will check it (the dry run, nothing saved), then accepted in a save: A only, kept on the suggestion.
    first(await A.adminUndoRobotCopies(sub(req, { nos: [id], dryRun: true }))); // fails with why it cannot be undone now
    await db().runTransaction(async (tx) => {
      const p = (await tx.get(payRef(sid, id))).data();
      const block = AP.undoAcceptBlock(p, admin);
      if (block) fail(block);
      tx.update(payRef(sid, id), { robotUndo: { ...p.robotUndo, accepted: { by: admin.name, byEmail: admin.email, at: new Date() } } });
      log(sid, admin, "Accepted Claude's undo suggestion", `${id} ${p.bp} ${rand(p.amount)}: a copy of ${p.robotUndo.copyOf}. A different full admin confirms it`, tx);
    });
    return ok(row.key, 'accepted', 'a different full admin confirms it');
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
    const out = reps.map((row) => { const id = AP.idOfKey(row.key); return okIds.has(id) ? ok(row.key, 'asked', `${r.no} asked: a different full admin confirms it`) : { key: row.key, ok: false, error: `${id}: ${why.get(id) || 'not right now: put it right by hand'}` }; });
    const also = [...okIds].filter((id) => !reps.some((row) => AP.idOfKey(row.key) === id));
    if (also.length && out.length) out[0].text = `${out[0].text || ''}; asked with the others that are right now: ${also.join(', ')}`;
    return out;
  } catch (e) { return reps.map((row) => ({ key: row.key, ok: false, error: errText(e) })); }
}

/** Step B for one row: it must have been opened by this admin; then the route that decides it. */
async function confirmOne(req, sid, admin, row, bossEmail) {
  const id = AP.idOfKey(row.key);
  const opened = (await openRef(sid, row.key).get()).data() || {};
  const notOpened = AP.openBlock(row.key, opened.opened, admin.email);
  if (notOpened) fail(notOpened);
  if (row.group === 'prop') { const x = first(await A.adminProposalDecide(sub(req, { step: 'confirm', no: id }))); return ok(row.key, x.status || 'confirmed'); }
  if (row.group === 'tuw') { await A.adminDecidePayment(sub(req, { no: id, decision: 'confirmed' })); return ok(row.key, 'confirmed', 'the top-up is confirmed'); }
  if (row.group === 'fix') {
    const f = (await db().doc(`${S(sid)}/fixes/${id}`).get()).data();
    const block = AP.fixConfirmBlock(f, admin, bossEmail);
    if (block) fail(block);
    const r = await adminFixDecide(sub(req, { no: id, decision: 'confirmed' }));
    return ok(row.key, 'done', r && r.result && r.result.refused && r.result.refused.length ? `not made: ${r.result.refused.slice(0, 3).join('; ')}` : '');
  }
  if (row.group === 'undo') {
    const p = await payOf(sid, id);
    const block = AP.undoConfirmBlock(p, admin, bossEmail);
    if (block) fail(block);
    const x = first(await A.adminUndoRobotCopies(sub(req, { nos: [id] })));
    await log(sid, admin, "Confirmed Claude's undo suggestion", `${id} ${p.bp}: undone as a copy of ${p.robotUndo.copyOf}. Accepted by ${p.robotUndo.accepted.by || 'an admin'}`);
    return ok(row.key, 'undone', (x.owes || []).length ? `owes again: ${x.owes.join(', ')}` : '');
  }
  return notStep(row.key, 'confirm');
}

/** Turn one row down with the reason chip (each route keeps its own words: the chip, and that it came from here). */
async function rejectOne(req, sid, admin, row, chip, note) {
  const id = AP.idOfKey(row.key), why = AP.chipWhy(chip, note);
  if (row.group === 'prop') { await A.adminProposalDecide(sub(req, { step: 'reject', no: id, chip, note: String(note || '') })); return ok(row.key, 'rejected'); }
  if (row.group === 'tus') { await A.adminTopUpDismiss(sub(req, { no: id, why })); return ok(row.key, 'dismissed'); }
  if (row.group === 'tuw') fail(`${id}: turn a top-up down in To do, where you choose the reason the member reads.`);
  if (row.group === 'rep') { await A.adminBankRepairDrop(sub(req, { id, reason: why })); return ok(row.key, 'dropped'); }
  if (row.group === 'undo') { await A.adminRobotUndoDismiss(sub(req, { no: id, note: why })); return ok(row.key, 'dismissed'); }
  if (row.group === 'fix') { await adminFixDecide(sub(req, { no: id, decision: 'rejected', note: why })); return ok(row.key, 'rejected'); }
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
 * Full admins (people): { step: 'accept' | 'confirm' | 'reject', keys, chip?, note? } -> { results: [{ key, ok, status, text? } or { key,
 * ok: false, error }], done }. Each row on its own: one that cannot be done says why and the others go on. The limits are checked first
 * (approvals.js bulkBlock: at most 10 that change money in one Confirm, 25 in all).
 */
export const adminApprovalsDecide = onCall(async (req) => {
  const { sid, step, keys, chip, note } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  const list = (Array.isArray(keys) ? keys : []).map(String);
  if (!list.every((k) => AP.KEY_RE.test(k))) fail('Not found.');
  if (step === 'reject' && !(chip in AP.CHIPS)) fail('Choose why: Wrong record, Already fixed or Not sure.');
  const rows = [];
  for (const k of list) rows.push(await rowFacts(sid, k));
  const block = AP.bulkBlock(step, rows);
  if (block) fail(block);
  const boss = await robotFor(sid), bossEmail = String((boss && boss.email) || '').toLowerCase();
  const results = [];
  if (step === 'accept') results.push(...await acceptRepairs(req, sid, admin, rows.filter((r) => r.group === 'rep')));
  for (const row of rows.filter((r) => !(step === 'accept' && r.group === 'rep'))) {
    try {
      results.push(step === 'accept' ? await acceptOne(req, sid, admin, row) : step === 'confirm' ? await confirmOne(req, sid, admin, row, bossEmail) : await rejectOne(req, sid, admin, row, chip, note));
    } catch (e) { results.push({ key: row.key, ok: false, error: errText(e) }); }
  }
  const done = results.filter((r) => r.ok), bad = results.filter((r) => !r.ok);
  const word = { accept: 'accepted', confirm: 'confirmed', reject: 'turned down' }[step];
  await log(sid, admin, 'Approvals', `${done.length} of ${results.length} ${word}${done.length ? `: ${done.map((r) => AP.idOfKey(r.key)).slice(0, 25).join(', ')}` : ''}${bad.length ? ` · not: ${bad.map((r) => AP.idOfKey(r.key)).slice(0, 25).join(', ')}` : ''}`);
  return { ok: true, results, done: done.length };
});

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

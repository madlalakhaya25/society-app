// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.106.0 (WO-12c), Bank and app > What Claude did: every change of Claude's that was made, each with what it was, why, when, and Put back
// where there is one. Two kinds:
//   a proposal two admins confirmed (adminproposals.js): Put back asks a second admin, as before, within 30 days (adminProposalPutBack);
//   a log line of a change written straight into the database (via 'claude:database', before 2.105.0): the app has no Put back for it.
// The ones turned down, expired or out of date are sent too (they were on Claude's proposals page, which is only the settings now).
// Read only, for full admins (people). Names of admins only as that page showed them; never an email, and never who took an accept back.
import { onCall, db } from './core.js';
import { asAdmin } from './adminauth.js';
import * as ledger from './ledger.js';
import * as P from './proposals.js';
import { effectLines, proofLines } from './propeffect.js';
import { toMs } from './rules.js';
import './adminproposals.js'; // registers every kind, so putBackBlock knows which have a Put back

/** What a log line of a change written straight into the database carries (adminauth.js log's via). */
export const DB_VIA = 'claude:database';
/** At most this many log lines are read, and this many that were not made are sent. */
const LOG_MAX = 200, NOT_DONE = 100;
const PLAIN = ['no', 'kind', 'ofKind', 'of', 'label', 'target', 'change', 'reason', 'putBack', 'staleWhy'];
const byAt = (x, more = {}) => (x ? { by: x.by || '', at: x.at || null, ...more } : null);
/** When it was made (or turned down, or expired), for the order. */
const whenOf = (p) => toMs((p.confirmed || p.rejected || {}).at || p.expiredAt || p.staleAt || p.createdAt) || 0;

/** One proposal as the page shows it (pure): numbers, words and the names the page always showed. */
export function didRow(p, now = Date.now()) {
  const c = p.confirmed, r = p.rejected, ev = p.evidence || {}, statusNow = P.statusNow(p, now), block = statusNow === 'confirmed' ? P.putBackBlock(p, now) : '';
  return { ...Object.fromEntries(PLAIN.filter((k) => p[k] != null).map((k) => [k, p[k]])), at: whenOf(p), statusNow, person: !!(P.kindOf(p.kind) || {}).person,
    evidence: { ...(ev.line ? { line: ev.line } : {}), ...(ev.from ? { from: ev.from } : {}), ...(ev.slipRead != null ? { slipRead: ev.slipRead } : {}) },
    ...(p.alone ? { alone: true } : {}), ...(p.result && (p.result.tied || p.result.held) ? { result: { tied: p.result.tied || null, held: p.result.held || null } } : {}),
    does: effectLines(p.effect), proof: proofLines(p.evidence), accepted: byAt(p.accepted), confirmed: byAt(c, c && c.override ? { override: { by: c.override.by || '', why: c.override.why || '' } } : {}),
    rejected: byAt(r, r ? { chip: r.chip || '', note: r.note || '' } : {}),
    // Put back, as the server allows it: 'yes', or '' with why not (noBack).
    mayPutBack: statusNow === 'confirmed' && !block ? 'yes' : '', ...(block ? { noBack: block } : {}) };
}
/**
 * The page's lists (pure): { did: [newest first: { src: 'prop', … } or { src: 'db', key, action, details, at }], notDone }. A put-back is
 * not a row of its own: it is said on the change it put back (putBack).
 */
export function didLists(props, lines, now = Date.now()) {
  const rows = (props || []).filter((p) => p && p.no && p.kind !== 'putBack').map((p) => ({ src: 'prop', ...didRow(p, now) })), newest = (a, b) => b.at - a.at || (String(a.no || a.key) < String(b.no || b.key) ? 1 : -1);
  const db1 = (lines || []).map((l) => ({ src: 'db', key: l.id, action: String(l.action || ''), details: String(l.details || ''), at: toMs(l.at) || 0 }));
  return { did: [...rows.filter((r) => r.statusNow === 'confirmed'), ...db1].sort(newest),
    notDone: rows.filter((r) => ['rejected', 'expired', 'stale'].includes(r.statusNow)).sort(newest).slice(0, NOT_DONE) };
}

/** Full admins (people): what Claude did: { did, notDone } (didLists). The proposals are a kept read (kept.js): read again only when one changed. */
export const adminClaudeDid = onCall(async (req) => {
  const { sid } = req.data || {};
  await asAdmin(req, sid, { full: true });
  const S = `societies/${sid}`;
  const [props, lines] = await Promise.all([
    ledger.keptData(`${S}/proposals`, 'all', db().collection(`${S}/proposals`), 'no', 'proposals'),
    db().collection(`${S}/log`).where('via', '==', DB_VIA).limit(LOG_MAX).get(),
  ]);
  return didLists(props, lines.docs.map((d) => ({ ...d.data(), id: d.id })));
});

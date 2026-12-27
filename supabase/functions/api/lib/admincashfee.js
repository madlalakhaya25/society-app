// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.100.0, the cash deposit fees in the ledger (the rules are in cashfees.js):
//   cashFeeSync       the one place that adds them. The app's own booking from ties already approved, so no second admin for each R5. It
//                     runs in every money check (each night and "Check now", nightcheck.js), after a statement is saved, after Put back
//                     (adminbankgap.js), after ties confirmed in Approvals (adminapprovals.js), and when it is switched on. Whatever is
//                     missed is put right the next night. It never fails what it runs after: a problem is kept in Errors and slow calls.
//   cashFeeState      read only, for the switch's preview: what would be added now, and what is in the ledger
// The switch is adminsuper.js adminSetCashFees (off unless a super admin switched it on). Off: nothing is added and nothing changes.
import * as ledger from './ledger.js';
import { db } from './core.js';
import { log } from './adminauth.js';
import { cashFeePlan, feeCounts } from './cashfees.js';
import { depositIds } from './banklines.js';
import { readCredits, withFullCredit } from './credits.js';
import { recordFault } from './errlog.js';
import { rand } from './fmt.js';
import { closedKeys } from './closemonth.js'; // 2.107.0

const S = (sid) => `societies/${sid}`;
const THE_APP = { name: 'The app', email: '' };
/** Entries saved in one transaction. */
const BATCH = 100;
/** Does the app add the cash deposit fees? Off unless on is exactly true. */
export const cashFeesOn = (society) => !!(society && society.cashFees && society.cashFees.on === true);

/** What the plan reads (only the fields it uses). */
async function load(sid) {
  const all = (c, key, fields, q = (x) => x) => { const col = q(db().collection(`${S(sid)}/${c}`)); return ledger.allData(fields ? ledger.only(col, fields) : col, key, c); };
  const [bankLines, statementLines, deposits, payments, members, credits, entries] = await Promise.all([
    all('bankLines', 'key', ['key', 'd', 'desc', 'in', 'bal', 'handTie']), all('statementLines', 'key', ['key', 'payNos', 'keptFee', 'joinGroup', 'joinFee']), all('deposits', 'id'),
    all('payments', 'no', ['no', 'bp', 'amount', 'status', 'topUpOf']), all('members', 'bp', ['bp', 'creditLog']), readCredits(sid),
    all('ledger', 'id', null, (c) => c.where('kind', 'in', ['cashFee', 'other']))]);
  return { bankLines, statementLines, deposits, payments, members: withFullCredit(members, credits), ledger: entries, depositIds: await depositIds(bankLines) };
}
const NEEDS = ['bankLines', 'statementLines', 'deposits', 'payments', 'members', 'ledger', 'depositIds'];
const planOf = (d) => cashFeePlan({ ...d, entries: d.ledger });
/** 2.107.0: without the fees on lines of a closed month: nothing is added there until two admins re-open it, and the others still are. */
const openOnly = async (sid, add) => { const shut = add.length ? await closedKeys(sid) : new Set(); return shut.size ? add.filter((e) => !shut.has(e.line)) : add; };
const societyOf = async (sid) => (await db().doc(S(sid)).get()).data() || {};

/** Save the entries not there yet. The switch is read again in the same save: switched off meanwhile, nothing is added. */
async function save(sid, add, at) {
  const out = [];
  for (let i = 0; i < add.length; i += BATCH) {
    const some = add.slice(i, i + BATCH), refs = some.map((e) => ledger.ledgerRef(sid, e.id));
    const go = () => db().runTransaction(async (tx) => {
      const [soc, ...had] = await tx.getAll(db().doc(S(sid)), ...refs);
      if (!cashFeesOn(soc.data())) return [];
      const mine = some.filter((e, j) => !had[j].exists).map((e) => ({ ...e, by: THE_APP.name, byEmail: '', at }));
      for (const e of mine) tx.create(ledger.ledgerRef(sid, e.id), e);
      return mine;
    });
    // Another run added one of them at the same moment: read again, and only what is still missing is added.
    out.push(...await go().catch((e) => { if (/already exists/i.test(String(e && e.message))) return go(); throw e; }));
  }
  return out;
}

const say = (c) => [c.added ? `${c.added} ${c.added === 1 ? 'fee' : 'fees'} added (${rand(c.addedR)})` : '', c.back ? `${c.back} taken back (${rand(c.backR)})` : ''].filter(Boolean).join(', ');

/**
 * Add what the ledger needs now, once (see the top). data: every record already read (nightcheck.js loadAll: the new entries are put in
 * data.ledger too, so the checks see them); without it they are read here, only while the switch is on. Never throws. Returns what was
 * added ({ added, addedR, back, backR }), or null (off, or it could not be done).
 */
export async function cashFeeSync(sid, { data = null, now = Date.now() } = {}) {
  try {
    if (!cashFeesOn(data ? data.society : await societyOf(sid))) return null;
    const d = data || await load(sid);
    if (NEEDS.some((k) => !d[k])) return null; // a read failed (kept as a fault by nightcheck.js): never work it out from part of the records
    const made = await save(sid, await openOnly(sid, planOf(d).add), new Date(now));
    if (data) data.ledger.push(...made);
    const c = feeCounts(made);
    if (made.length) await log(sid, THE_APP, 'Cash deposit fees in the ledger', `${say(c)}. The R5 a member adds on a cash deposit, kept by the society`);
    return c;
  } catch (e) {
    await recordFault(sid, 'cashFees', e).catch(() => {});
    return null;
  }
}

/** What a run would add now ({ added, addedR, back, backR }), and the fees in the ledger ({ count, amount }). Nothing is saved. */
export async function cashFeeState(sid) {
  const p = planOf(await load(sid));
  return { add: feeCounts(await openOnly(sid, p.add)), booked: p.booked };
}

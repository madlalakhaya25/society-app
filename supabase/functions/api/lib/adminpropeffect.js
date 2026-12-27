// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.105.0, "If you do this" (the rules and why: propeffect.js): reads the records and works out what a proposal changes. Used when Claude
// proposes (adminProposalAdd: kept on the proposal) and when a full admin accepts (adminproposals.js acceptOne: worked out again).
// It only reads. A kind says two things (proposals.js registerKind):
//   memberAfter(facts, plan)              the member as the plan leaves them; a kind without it never changes a member
//   bankAfter(sid, prop, plan, facts)     how its save changes the records Bank vs app reads (propeffect.AFTER), as a function on them
// The records Bank vs app reads are kept while nothing in them changed (adminbankgap.js bankNow): an admin accepts up to 25 at a time, and
// accepting changes none of them. They are never changed here (propeffect.js makes copies), so they are safe to use again.
import { db } from './core.js';
import { bankNow, gapOn } from './adminbankgap.js';
import { memberNow, statementOf } from './propeffect.js';

const S = (sid) => `societies/${sid}`;
/** What this proposal does to the member and to Bank vs app (propeffect.js), from its plan (state 'ok') and the facts it was made from. */
export async function effectOf(sid, society, def, prop, plan, facts) {
  const at = new Date(), bp = String((prop.target || {}).bp || '');
  const [member, calls, bank, make] = await Promise.all([
    facts.member || (bp ? db().doc(`${S(sid)}/members/${bp}`).get().then((x) => x.data() || null) : null),
    db().collection(`${S(sid)}/calls`).where('open', '==', true).get().then((x) => x.docs.map((d) => ({ ...d.data(), id: d.id }))),
    def.bankAfter ? bankNow(sid, society) : null, def.bankAfter ? def.bankAfter(sid, prop, plan, facts) : null]);
  const out = { at };
  if (member) out.member = { bp, before: memberNow(member, society, calls), after: memberNow(def.memberAfter ? def.memberAfter(facts, plan) : member, society, calls) };
  const p = facts.p || {}, ch = prop.change || {};
  const st = bank && statementOf(bank.list, bank.recs, { key: ch.lineKey, days: [ch.day, p.paidOn] });
  if (!st) return { ...out, sides: null };
  const rec = bank.recs.find((r) => r.id === st.id);
  if (!bank.before.has(st.id)) bank.before.set(st.id, gapOn(bank.data, st, rec).sides);
  return { ...out, st: { id: st.id, from: st.from, to: st.to }, sides: { before: bank.before.get(st.id), after: make ? gapOn(make(bank.data), st, rec).sides : bank.before.get(st.id) } };
}

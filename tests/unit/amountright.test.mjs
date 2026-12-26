// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.93.0, fewer money tools: one "Put the amount right" button. Less money in the bank than the payment counts: a full admin asks
// (amountright.js, kind amountDown), a different full admin opens the line and confirms it in Approvals, and it is made exactly as
// Claude's setAmount is (the same payment, a difference entry in the ledger, money paid ahead less). More money in the bank: a top-up
// (topup.js, unchanged). The same two-admin rules, caps and "Super admin confirms alone" as setAmount; it works while Claude's proposals
// are switched off. And the pure bits of the other one-button tools (Bring it back, Money in, Reject or withdraw). Every number is invented.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import * as P from '../../supabase/functions/api/lib/proposals.js';
import * as ledger from '../../supabase/functions/api/lib/ledger.js';
import { adminProposals, adminProposalOpen, adminProposalDecide, adminProposalPutBack } from '../../supabase/functions/api/lib/adminproposals.js';
import { adminAmountRight, whyOf, KIND } from '../../supabase/functions/api/lib/amountright.js';
import { ROBOT_ACTIONS, ROBOT_EMAIL } from '../../supabase/functions/api/lib/robot.js';
import { ACTION_NAMES } from '../../supabase/functions/api/lib/app.js';
// The admin site's pure rules, without the page modules they import (those need a browser): the imports are taken off, R is given.
const pure = (f, pre = '') => import(`data:text/javascript,${encodeURIComponent(pre + readFileSync(new URL(`../../web/admin/${f}`, import.meta.url), 'utf8').replace(/^import .*$/gm, ''))}`);
const R = "const R = (n) => 'R' + Number(n).toFixed(2);\n";
const { wayOf, lessText, LABEL } = await pure('amountright.js', R);
const { backWay, backOff, notACopy } = await pure('bringback.js');
const { inRow } = await pure('bookin.js');

const src = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const SID = 'demo', S = `societies/${SID}`, t = (s) => new Date(s);
const KEY = 'L0123456789abcdef';
const as = (who, data) => ({ auth: { uid: who, token: { email: `${who}@test.local`, email_verified: true } }, data: { sid: SID, ...data } });
const robot = (data) => ({ auth: { uid: 'robot', token: { robot: true, email: ROBOT_EMAIL, email_verified: true, uid: 'robot' } }, data: { sid: SID, ...data } });
const adm = (n, extra) => ({ name: `Admin ${n}`, email: `${n}@test.local`, role: 'full', popia: { version: '1' }, ...extra });
let docs;
const pay = (no) => docs[`${S}/payments/${no}`];
const prop = (no) => docs[`${S}/proposals/${no}`];
const entries = () => Object.entries(docs).filter(([p]) => p.startsWith(`${S}/ledger/`)).map(([, d]) => d);
const payments = () => Object.entries(docs).filter(([p]) => p.startsWith(`${S}/payments/`)).map(([, d]) => d);

/** P-0101: R150 confirmed (R75 for L-0001, R75 ahead), recorded by Admin rec; its one bank line shows R75. Claude's proposals are OFF. */
function world() {
  docs = {
    [S]: { name: 'Demo', levy: 75, regFee: 65, popiaVersion: '1' },
    [`${S}/admins/owner@test.local`]: adm('owner', { super: true, bp: 'BP-0009' }),
    [`${S}/admins/a@test.local`]: adm('a'), [`${S}/admins/b@test.local`]: adm('b'), [`${S}/admins/rec@test.local`]: adm('rec'),
    [`${S}/admins/c@test.local`]: adm('c', { bp: 'BP-0001' }), [`${S}/admins/look@test.local`]: adm('look', { role: 'limited' }),
    [`${S}/stats/roster`]: { list: [] },
    [`${S}/calls/L-0001`]: { id: 'L-0001', open: false, amount: 75, openedAt: t('2026-11-20') },
    [`${S}/members/BP-0001`]: { bp: 'BP-0001', name: 'Made', surname: 'Up', status: 'active', joinedAt: t('2026-10-01'), regFee: { status: 'paid' }, credit: 75, creditLog: [], calls: { 'L-0001': 'paid' } },
    [`${S}/payments/P-0101`]: { no: 'P-0101', bp: 'BP-0001', amount: 150, status: 'confirmed', items: ['L-0001', 'ADV1'], paidOn: '2026-12-03', source: 'statement', recordedBy: 'rec@test.local',
      decidedBy: 'Admin a', decidedByEmail: 'a@test.local', decidedAt: t('2026-12-04'), applied: { paid: ['L-0001'], credit: 75, roundup: 0, short: {}, parts: { reg: 0, contrib: 75, ahead: 75, extra: 0 } } },
    [`${S}/ledger/pay-P-0101`]: { id: 'pay-P-0101', dir: 'in', kind: 'payment', amount: 150, cents: true, parts: { reg: 0, contrib: 75, ahead: 75, extra: 0 }, day: '2026-12-03', ref: 'P-0101', bp: 'BP-0001' },
    [`${S}/bankLines/${KEY}`]: { key: KEY, d: '2026-12-03', desc: 'INVENTED LINE', in: 75, out: 0, fee: 0, bal: 1075 },
    [`${S}/statementLines/${KEY}`]: { key: KEY, d: '2026-12-03', amount: 75, payNos: ['P-0101'], how: 'admins' },
  };
  env.db = memDb(docs);
  env.files = { signedUrl: async (p) => `https://files.invalid/${encodeURIComponent(p)}`, upload: async () => {} };
}
const WHY = 'The bank line shows R75';

test('a person asks (never Claude), a different full admin opens the line and confirms: the same record as setAmount, the ledger adds up', async () => {
  world();
  assert.ok(ACTION_NAMES.includes('adminAmountRight') && !ROBOT_ACTIONS.has('adminAmountRight'), 'never Claude');
  await assert.rejects(adminAmountRight(robot({ no: 'P-0101', to: 75, why: WHY })), /Claude|permission/i);
  await assert.rejects(adminAmountRight(as('look', { no: 'P-0101', to: 75, why: WHY })), /full admins|permission/i);
  await assert.rejects(adminAmountRight(as('c', { no: 'P-0101', to: 75, why: WHY })), /own|your/i);
  await assert.rejects(adminAmountRight(as('a', { no: 'P-0101', to: 75, why: 'no' })), /Say why/);
  await assert.rejects(adminAmountRight(as('a', { no: 'P-0101', to: 160, why: WHY })), /more money is a top-up/);
  await assert.rejects(adminAmountRight(as('a', { no: 'P-0101', to: 100, why: WHY })), /Not asked: bank line L012345 is R75, not R100\./);
  await assert.rejects(adminAmountRight(as('a', { no: 'P-0101', to: 70, why: WHY })), /only R75 of P-0101 became money paid ahead/);
  const r = await adminAmountRight(as('a', { no: 'P-0101', to: 75, why: WHY }));
  assert.deepStrictEqual(r, { ok: true, no: 'Q-0001' });
  const q = prop('Q-0001');
  assert.deepStrictEqual([q.kind, q.status, q.accepted.byEmail, q.change.from, q.change.to, q.change.lineKey, q.forEmail, q.reason], [KIND, 'accepted', 'a@test.local', 150, 75, KEY, '', WHY]);
  assert.strictEqual(P.propWords(q), 'P-0101 BP-0001: R150 to R75 (bank line L012345)');
  assert.strictEqual((await adminProposals(robot({}))).list.find((x) => x.no === 'Q-0001').reason, undefined, "Claude never reads a person's words");
  await assert.rejects(adminAmountRight(as('b', { no: 'P-0101', to: 75, why: WHY })), /already has a fix waiting \(Q-0001\)/);
  // The setAmount rules: not the asker, not the recorder, not their own membership, the line opened first.
  await assert.rejects(adminProposalDecide(as('a', { step: 'confirm', no: 'Q-0001' })), /You accepted Q-0001/);
  await assert.rejects(adminProposalDecide(as('rec', { step: 'confirm', no: 'Q-0001' })), /You recorded or added what Q-0001 corrects/);
  await assert.rejects(adminProposalDecide(as('c', { step: 'confirm', no: 'Q-0001' })), /your own membership/);
  await assert.rejects(adminProposalDecide(as('b', { step: 'confirm', no: 'Q-0001' })), /Open the bank line on the card first/);
  await adminProposalOpen(as('b', { no: 'Q-0001', what: 'line' }));
  // Claude's proposals are switched off: a person's ask is not frozen with them.
  const done = await adminProposalDecide(as('b', { step: 'confirm', no: 'Q-0001' }));
  assert.strictEqual(done.results[0].status, 'confirmed');
  assert.strictEqual(pay('P-0101').amount, 75);
  assert.strictEqual(pay('P-0101').applied.credit, 0);
  assert.strictEqual(docs[`${S}/members/BP-0001`].credit, 0);
  assert.strictEqual(docs[`${S}/ledger/pay-P-0101`].amount, 150, 'the first entry is never changed');
  const e1 = docs[`${S}/ledger/pay-P-0101-set1`];
  assert.deepStrictEqual([e1.amount, e1.parts.ahead, e1.ref], [-75, -75, 'P-0101']);
  assert.ok(ledger.ledgerCheck(entries(), payments(), []).ok);
  assert.strictEqual(ledger.ledgerTotals(entries()).in, 75);
  assert.strictEqual(docs[`${S}/private/proposalDays`].confirmed, 75, 'counted in the R2,000 a day, as setAmount');
  assert.deepStrictEqual(pay('P-0101').amountSets.map((s) => [s.prop, s.by, s.approvedBy]), [['Q-0001', 'Admin a', 'Admin b']]);
  // Put back the same way as setAmount.
  const pb = await adminProposalPutBack(as('owner', { no: 'Q-0001', reason: 'the line was the other payment' }));
  await adminProposalOpen(as('b', { no: pb.no, what: 'line' }));
  await adminProposalDecide(as('b', { step: 'confirm', no: pb.no }));
  assert.strictEqual(pay('P-0101').amount, 150);
  assert.ok(ledger.ledgerCheck(entries(), payments(), []).ok);
});

test('the setAmount rules hold: R500 at most, no top-ups, the line tied to it alone; a payment with no line is a top-up', async () => {
  world();
  docs[`${S}/payments/P-0101`].topUps = ['P-0102'];
  await assert.rejects(adminAmountRight(as('a', { no: 'P-0101', to: 75, why: WHY })), /has a top-up \(P-0102\)/);
  world();
  docs[`${S}/statementLines/${KEY}`].payNos = ['P-0101', 'P-0105'];
  await assert.rejects(adminAmountRight(as('a', { no: 'P-0101', to: 75, why: WHY })), /Not asked/);
  world();
  delete docs[`${S}/statementLines/${KEY}`];
  await assert.rejects(adminAmountRight(as('a', { no: 'P-0101', to: 75, why: WHY })), /no bank line tied/);
  assert.deepStrictEqual([whyOf('ok').error ? 1 : 0, whyOf('Account 1234567890 is the one').error ? 1 : 0, whyOf(WHY).why], [1, 1, WHY]);
});

/* ---------------- the pages (pure) ---------------- */

test('Put the amount right: less in the bank asks to set it, anything else is a top-up', () => {
  const f = (amount, total) => ({ pay: { no: 'P-0101', amount, status: 'confirmed' }, line: total == null ? null : { total, d: '2026-12-03' } });
  assert.deepStrictEqual([wayOf(f(150, 75)), wayOf(f(75, 90)), wayOf(f(75, null)), wayOf(f(75, 75))], ['less', 'more', 'more', 'more']);
  assert.match(lessText('P-0101', f(150, 75)), /^Put P-0101 right: R150\.00 to R75\.00, what its bank line \(2026-12-03\) shows\?/);
  assert.strictEqual(LABEL, 'Put the amount right');
  assert.match(src('web/admin/members.js'), /data-topup="\$\{esc\(p\.no\)\}">\$\{RIGHT\}<\/button>/);
  assert.match(src('web/admin/bankfix.js'), /gid === 'differs' && pays\.length === 1/);
});

test('Bring it back: Restore for a copy (super admins), Re-open for the rest; nothing for a restored one', () => {
  assert.deepStrictEqual([backWay({ status: 'undone', undonePair: 'P-0001' }), backWay({ status: 'undone' }), backWay({ status: 'rejected' }), backWay({ status: 'undone', undonePair: 'P-1', restored: true }), backWay({ status: 'confirmed' })],
    ['restore', 'reopen', 'reopen', '', '']);
  assert.match(backOff({ status: 'undone', undonePair: 'P-0001' }), /A super admin can bring it back/);
  assert.strictEqual(backOff({ status: 'undone', undonePair: 'P-0001' }, { isSuper: true }), '');
  assert.match(backOff({ status: 'undone', undonePair: 'P-1', restored: true }), /Restored already/);
  assert.ok(notACopy('P-0001 was undone for another reason, not as the same money as another payment. Only a payment undone as a copy can be restored. To check it again, use "Re-open: back to To do".'));
  assert.match(src('supabase/functions/api/lib/restore.js'), /Only a payment undone as a copy can be restored/, 'the words Bring it back reads');
});

test('Money out takes money in with no member from Bank and fixes; Reject holds "I recorded this by mistake"', () => {
  assert.deepStrictEqual(inRow({ keys: [KEY], amount: 1865 }, 'bank interest'), { kind: 'moneyIn', lineKey: KEY, amount: 18.65, reason: 'bank interest' });
  assert.strictEqual(inRow({ keys: [KEY, KEY], amount: 1865 }, 'x'), null);
  assert.strictEqual(inRow({ keys: [KEY], amount: -500 }, 'x'), null);
  const items = src('web/admin/todoitems.js');
  assert.match(items, /MISTAKE = 'I recorded this by mistake \(only the recorder; the member sees nothing; the bank line is freed\)'/);
  assert.match(src('web/admin/bankfix.js'), /data-bgbookin="\$\{code\}" aria-label="No member: book it with Money out">Money out<\/button>/, 'short at 320 px');
  assert.doesNotMatch(src('web/admin/calls.js'), /tile\('cash'/, 'Cash paid in together is hidden; its page stays');
  assert.match(src('web/admin/app.js'), /if \(v === 'cash'\) return cashView\(\)/);
});

/* ---------------- 2.93.0, the review of #366 ---------------- */

const logs = () => Object.entries(docs).filter(([p]) => p.startsWith(`${S}/log/`)).map(([, d]) => d);

test('the admin Claude works for confirms a fix another admin asked (it is not Claude\'s); every other confirm rule still holds; person words in the log', async () => {
  world();
  await adminAmountRight(as('a', { no: 'P-0101', to: 75, why: WHY }));
  // The owner (the super admin Claude works for) still opens the line first, as anyone.
  await assert.rejects(adminProposalDecide(as('owner', { step: 'confirm', no: 'Q-0001' })), /Open the bank line on the card first/);
  await adminProposalOpen(as('owner', { no: 'Q-0001', what: 'line' }));
  const row = (await adminProposals(as('owner', {}))).list.find((x) => x.no === 'Q-0001');
  assert.strictEqual(row.mayConfirm, 'yes', 'the list offers it too');
  assert.strictEqual(row.mayOverride, undefined, 'no reason asked: the rule "Claude works for you" is not lifted, it does not apply');
  const done = await adminProposalDecide(as('owner', { step: 'confirm', no: 'Q-0001' }));
  assert.strictEqual(done.results[0].status, 'confirmed');
  assert.strictEqual(prop('Q-0001').confirmed.override, undefined);
  assert.strictEqual(pay('P-0101').amount, 75);
  const l = logs().map((x) => x.action);
  assert.ok(l.includes('Confirmed the amount fix'), l.join(' | '));
  assert.ok(!l.some((x) => /Claude/.test(x)), l.join(' | '));
  // Claude's own proposals keep the rule (proposals.js confirmBlock with the boss in bosses).
  assert.match(P.confirmBlock({ no: 'Q-0009', kind: 'setAmount', status: 'accepted', accepted: { byEmail: 'a@test.local' }, opened: [{ email: 'owner@test.local', line: true, slip: true }] },
    { email: 'owner@test.local', name: 'Admin owner', role: 'full', super: true }, { bosses: ['owner@test.local'] }), /Claude works for you/);
});

test('an amount fix out of date says so in person words', async () => {
  world();
  await adminAmountRight(as('a', { no: 'P-0101', to: 75, why: WHY }));
  await adminProposalOpen(as('b', { no: 'Q-0001', what: 'line' }));
  docs[`${S}/payments/P-0101`] = { ...pay('P-0101'), amount: 140 };
  await assert.rejects(adminProposalDecide(as('b', { step: 'confirm', no: 'Q-0001' })), /^Error: This fix is out of date: /);
  assert.strictEqual(prop('Q-0001').status, 'stale');
  const l = logs().map((x) => x.action);
  assert.ok(l.includes('Amount fix out of date') && !l.some((x) => /Claude/.test(x)), l.join(' | '));
});

test('the accept of an amount fix is never taken back (it would hold the payment); the asker turns it down instead', async () => {
  world();
  await adminAmountRight(as('a', { no: 'P-0101', to: 75, why: WHY }));
  const row = (await adminProposals(as('a', {}))).list.find((x) => x.no === 'Q-0001');
  assert.strictEqual(row.mayUnaccept, undefined, 'not offered');
  await assert.rejects(adminProposalDecide(as('a', { step: 'unaccept', no: 'Q-0001' })), /Q-0001 was accepted by the admin who asked for it\. Turn it down \(Not right\) instead\./);
  await assert.rejects(adminProposalDecide(as('owner', { step: 'unaccept', no: 'Q-0001', why: 'the wrong payment was picked' })), /Turn it down \(Not right\) instead/);
  assert.strictEqual(prop('Q-0001').status, 'accepted');
  const r = await adminProposalDecide(as('a', { step: 'reject', no: 'Q-0001', chip: 'wrong', note: 'Picked the wrong payment' }));
  assert.strictEqual(r.results[0].status, 'rejected');
  assert.strictEqual(prop('Q-0001').status, 'rejected');
  assert.strictEqual(pay('P-0101').amount, 150, 'nothing changed');
  // Freed: a new fix can be asked.
  assert.deepStrictEqual(await adminAmountRight(as('b', { no: 'P-0101', to: 75, why: WHY })), { ok: true, no: 'Q-0002' });
  assert.ok(logs().map((x) => x.action).includes('Turned down the amount fix'));
});

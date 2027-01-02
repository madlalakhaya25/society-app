// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.128.0 (the owner, 2 Jan 2027): "Rejected" on a payment, and nobody could tell why. Who, when, why, the admin's note and which money it
// is the same as are kept on the payment and shown to full admins, never sent to a member, a buddy or a pay link; "Add Why" says it
// afterwards, once, and changes nothing else; money added by hand says so in Credit History. The server's own code with the small in-memory
// store (memdb.mjs). Every name, number and amount is invented.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import { read, memberCreditLine } from '../../supabase/functions/api/lib/reads.js';
import { adminDecidePayment } from '../../supabase/functions/api/lib/adminpay.js';
import { adminRejectPayments } from '../../supabase/functions/api/lib/adminrejectmany.js';
import { adminUndoPayment } from '../../supabase/functions/api/lib/admindoubles.js';
import { adminFixDecide } from '../../supabase/functions/api/lib/fixes.js';
import { adminReopenPayment } from '../../supabase/functions/api/lib/adminsuper.js';
import { adminWithdrawPayment } from '../../supabase/functions/api/lib/withdraw.js';
import { adminPaymentWhy, readNote } from '../../supabase/functions/api/lib/saywhy.js';
import { memberRequests } from '../../supabase/functions/api/lib/member.js';
import { memberBuddy, buddyInfo } from '../../supabase/functions/api/lib/buddy.js';
import { adminPayLink, payLinkInfo } from '../../supabase/functions/api/lib/paylink.js';
import { byHand } from '../../supabase/functions/api/lib/payhistory.js';
import { ROBOT_EMAIL } from '../../supabase/functions/api/lib/robot.js';
import { rejectedHtml, undoneWho, withdrawnWho, noReason, sameFrom, addedByHand, creditWords } from '../../web/admin/saywhy.js';
import { savesNothing } from '../../web/admin/popup.js';

const S = 'societies/demo', DAY = 864e5, ago = (d) => new Date(Date.now() - d * DAY);
const as = (who, data) => ({ auth: { token: { email: `${who}@test.local`, email_verified: true } }, data: { sid: 'demo', ...data } });
const adm = (n, x) => ({ name: `Admin ${n}`, email: `${n}@test.local`, role: 'full', popia: { version: '1' }, ...x });
const member = (bp, x) => ({ bp, name: 'Made', surname: 'Up', cell: '0720000001', status: 'active', joinedAt: ago(200), popia: { version: '1', acceptedAt: ago(90) }, regFee: { status: 'paid' }, credit: 0, creditLog: [], calls: { 'L-0001': 'paid' }, family: [], ...x });
const wait = (no, bp = 'BP-0042', x = {}) => ({ no, bp, member: 'Made Up', amount: 75, items: ['L-0002'], paidOn: '2026-12-12', receivedAt: ago(3), recordedBy: '', status: 'to-check', ...x });
let docs;
test.beforeEach(() => {
  docs = {
    [S]: { name: 'Demo', levy: 75, popiaVersion: '1', memberUrl: 'https://members.example.com/', bank: {} }, [`${S}/stats/roster`]: { list: [] },
    [`${S}/admins/a@test.local`]: adm('a'), [`${S}/admins/b@test.local`]: adm('b'), [`${S}/admins/boss@test.local`]: adm('boss', { super: true, bp: 'BP-0060' }), [`${S}/admins/look@test.local`]: adm('look', { role: 'limited' }),
    [`${S}/calls/L-0001`]: { id: 'L-0001', open: true, amount: 75, person: 'Gogo Invented', openedAt: ago(30) }, [`${S}/calls/L-0002`]: { id: 'L-0002', open: true, amount: 75, person: 'Mkhulu Invented', openedAt: ago(4) },
    [`${S}/members/BP-0042`]: member('BP-0042'), [`${S}/members/BP-0050`]: member('BP-0050'), [`${S}/members/BP-0060`]: member('BP-0060'),
    [`${S}/payments/P-0100`]: { ...wait('P-0100'), items: ['L-0001'], status: 'confirmed', decidedBy: 'Admin b', decidedAt: ago(20), applied: { paid: ['L-0001'], credit: 0, roundup: 0 } },
    [`${S}/ledger/pay-P-0100`]: { id: 'pay-P-0100', dir: 'in', kind: 'payment', amount: 75, parts: { contrib: 75 }, ref: 'P-0100' },
    [`${S}/payments/P-0101`]: wait('P-0101'), [`${S}/payments/P-0102`]: wait('P-0102'), [`${S}/payments/P-0500`]: wait('P-0500', 'BP-0050'),
    [`${S}/payments/P-0090`]: { ...wait('P-0090'), status: 'rejected', decidedBy: 'Admin b', decidedByEmail: 'b@test.local', decidedAt: ago(40) }, // before 2.55.6: no reason
    [`${S}/payments/P-0600`]: { ...wait('P-0600', 'BP-0060'), status: 'rejected', decidedBy: 'Admin b', decidedAt: ago(40) },
  };
  env.db = memDb(docs); env.secret = async () => 'unit-test-pepper'; env.files = { upload: async () => {} };
});
const pay = (no) => docs[`${S}/payments/${no}`];
const logs = (action) => Object.entries(docs).filter(([p, d]) => p.startsWith(`${S}/log/`) && d.action === action).map(([, d]) => d.details);
const text = (html) => html.replace(/<\/p>/g, '\n').replace(/<[^>]+>/g, '').replace(/&quot;/g, '"').trim();
const NOTE = 'Zebra words of an admin';

/* ---------- kept when it is rejected, withdrawn or undone ---------- */

test('a rejection keeps the note and which money it is the same as, and the log says both', async () => {
  const rej = (x) => adminDecidePayment(as('a', { no: 'P-0101', decision: 'rejected', memberWhy: 'double', ...x }));
  await assert.rejects(rej({ sameAs: 'P-0999' }), /P-0999 was not found/);
  await assert.rejects(rej({ sameAs: 'P-0500' }), /P-0500 is another member's payment/);
  await assert.rejects(rej({ sameAs: 'P-0090' }), /P-0090 is rejected, so it does not count/);
  for (const sameAs of ['P-0101', 'money', 'P-1']) await assert.rejects(rej({ sameAs }), /Type the number of the other payment/, sameAs);
  assert.strictEqual(pay('P-0101').status, 'to-check', 'nothing was saved');
  await rej({ sameAs: 'hand', note: NOTE });
  assert.deepStrictEqual([pay('P-0101').status, pay('P-0101').memberWhy, pay('P-0101').rejectNote, pay('P-0101').sameMoney], ['rejected', 'double', NOTE, 'hand']);
  await adminDecidePayment(as('a', { no: 'P-0102', decision: 'rejected', memberWhy: 'double', sameAs: 'P-0100' }));
  assert.deepStrictEqual([pay('P-0102').sameMoney, 'rejectNote' in pay('P-0102')], ['P-0100', false]);
  // With another reason it is not asked, so it is not kept.
  await adminDecidePayment(as('a', { no: 'P-0500', decision: 'rejected', memberWhy: 'bank', sameAs: 'hand', note: NOTE }));
  assert.ok(!('sameMoney' in pay('P-0500')));
  assert.deepStrictEqual(logs('Payment rejected'), [`P-0101 BP-0042 R75: Already added by hand: ${NOTE}`, 'P-0102 BP-0042 R75: Same money as P-0100', `P-0500 BP-0050 R75: ${NOTE}`]);
});

test('several at once, and Possible Doubles ("Same money as P-…" in the note): the same two fields', async () => {
  const r = await adminRejectPayments(as('a', { nos: ['P-0101', 'P-0102'], pairs: { 'P-0101': 'P-0100' }, memberWhy: 'double', note: NOTE }));
  assert.strictEqual(r.done, 2);
  assert.deepStrictEqual([pay('P-0101').sameMoney, pay('P-0101').rejectNote, pay('P-0102').sameMoney, pay('P-0102').rejectNote], ['P-0100', NOTE, undefined, NOTE]);
  assert.deepStrictEqual(readNote('Same money as p-0100'), { same: 'P-0100', note: '' });
  assert.deepStrictEqual(readNote('Same money as P-0100 or not?'), { same: '', note: 'Same money as P-0100 or not?' });
});

test('withdrawn and undone: the same question; another payment is the pair, as on Possible Doubles', async () => {
  Object.assign(pay('P-0101'), { recordedBy: 'a@test.local', source: 'statement' });
  await assert.rejects(adminWithdrawPayment(as('a', { no: 'P-0101', why: 'Recorded by mistake', sameAs: 'P-0500' })), /another member's payment/);
  await adminWithdrawPayment(as('a', { no: 'P-0101', why: 'Recorded by mistake', sameAs: 'hand' }));
  assert.deepStrictEqual([pay('P-0101').status, pay('P-0101').sameMoney], ['withdrawn', 'hand']);
  assert.match(logs('Payment withdrawn')[0], /Already added by hand: Recorded by mistake/);
  const undo = async (no, sameAs) => {
    await adminUndoPayment(as('a', { no, reason: NOTE, memberWhy: 'double', sameAs }));
    const fix = Object.values(docs).filter((d) => d.kind === 'undoPayment').pop();
    await adminFixDecide(as('b', { no: fix.no, decision: 'confirmed' })); return fix;
  };
  await assert.rejects(adminUndoPayment(as('a', { no: 'P-0100', reason: NOTE, memberWhy: 'double', sameAs: 'P-0500' })), /another member's payment/);
  const fix = await undo('P-0100', 'hand');
  assert.match(fix.summary, /the money was already added by hand/, 'the second admin sees it before approving');
  assert.deepStrictEqual([pay('P-0100').status, pay('P-0100').sameMoney, pay('P-0100').undonePair], ['undone', 'hand', undefined]);
  // Checked again: it starts clean.
  await adminReopenPayment(as('a', { no: 'P-0100', reason: 'Undone by mistake' }));
  assert.deepStrictEqual([pay('P-0100').status, pay('P-0100').sameMoney], ['to-check', null]);
  Object.assign(pay('P-0100'), { status: 'confirmed', applied: { paid: ['L-0001'], credit: 0, roundup: 0 } }); docs[`${S}/members/BP-0042`].calls = { 'L-0001': 'paid' };
  await undo('P-0100', 'P-0102');
  assert.deepStrictEqual([pay('P-0100').undonePair, pay('P-0100').sameMoney], ['P-0102', null]);
});

test('a rejected payment that is re-opened starts clean: the old note is never on the next decision', async () => {
  await adminDecidePayment(as('a', { no: 'P-0101', decision: 'rejected', memberWhy: 'double', sameAs: 'hand', note: NOTE }));
  await adminReopenPayment(as('boss', { no: 'P-0101', reason: 'Rejected by mistake' }));
  assert.deepStrictEqual([pay('P-0101').status, pay('P-0101').rejectNote, pay('P-0101').sameMoney], ['to-check', null, null]);
});

/* ---------- never the member ---------- */

test('no route of a member, a buddy or a pay link gives the note, the money it is the same as, or who added the reason', async () => {
  await adminDecidePayment(as('a', { no: 'P-0101', decision: 'rejected', memberWhy: 'double', sameAs: 'hand', note: NOTE }));
  await adminPaymentWhy(as('a', { no: 'P-0090', memberWhy: 'slip', note: NOTE }));
  Object.assign(pay('P-0090'), { rejectReason: NOTE });
  const token = { role: 'member', sid: 'demo', bp: 'BP-0042' }, me = (data = {}) => ({ auth: { uid: 'm', token }, data });
  const one = (await read(token, { path: `${S}/payments/P-0101` })).data, list = await read(token, { parent: `${S}/payments`, where: [['bp', '==', 'BP-0042']] });
  assert.strictEqual(list.docs.length, 4); assert.strictEqual(one.memberWhy, 'double');
  docs[`${S}/calls/L-0003`] = { id: 'L-0003', open: true, amount: 75, person: 'Malume Invented', openedAt: ago(3) }; // something to pay, for the two links
  const anyone = (data) => ({ auth: null, data: { sid: 'demo', ...data }, ip: '10.0.0.1' });
  const own = await memberBuddy(me()), link = await adminPayLink(as('a', { op: 'make', bp: 'BP-0042' }));
  const all = [one, list, (await read(token, { path: `${S}/members/BP-0042` })).data, await memberRequests(me()), own, await buddyInfo(anyone({ token: own.token })), await payLinkInfo(anyone({ token: link.url.split('?pay=')[1] }))];
  for (const x of all) assert.doesNotMatch(JSON.stringify(x), /Zebra|rejectNote|rejectReason|sameMoney|whyAdded|declined|Admin a|test\.local|"hand"/);
  assert.match(JSON.stringify((await read(as('a').auth.token, { path: `${S}/payments/P-0101` })).data), /Zebra/, 'a full admin gets it');
  await assert.rejects(read(as('look').auth.token, { path: `${S}/payments/P-0101` }), /permissions/, 'a limited admin reads no payments, as before');
});

/* ---------- Add Why ---------- */

test('Add Why: once, by a full admin, on a rejected payment with no reason; only the words change', async () => {
  const add = (who, x) => adminPaymentWhy(as(who, { no: 'P-0090', memberWhy: 'double', ...x }));
  const before = structuredClone(docs);
  await assert.rejects(add('look'), /Only full admins/);
  await assert.rejects(adminPaymentWhy({ auth: { token: { robot: true, email: ROBOT_EMAIL } }, data: { sid: 'demo', no: 'P-0090', memberWhy: 'double' } }), { code: 'permission-denied' });
  await assert.rejects(add('a', { memberWhy: 'because' }), /from the list/);
  await assert.rejects(add('a', { note: 'Phone 082 555 0123' }), /Nothing was saved/);
  await assert.rejects(add('a', { no: 'P-0101' }), /P-0101 is not rejected now/);
  await assert.rejects(add('a', { no: 'P-0777' }), /Payment not found/);
  await assert.rejects(add('boss', { no: 'P-0600' }), /BP-0060 is your own membership/);
  assert.deepStrictEqual(docs, before, 'a refusal saves nothing');
  await add('a', { sameAs: 'hand', note: NOTE });
  const { whyAdded, ...now } = pay('P-0090');
  assert.deepStrictEqual(now, { ...before[`${S}/payments/P-0090`], memberWhy: 'double', rejectNote: NOTE, sameMoney: 'hand' }, 'the status, the dates and who rejected it stay');
  assert.deepStrictEqual([whyAdded.by, whyAdded.byEmail], ['Admin a', 'a@test.local']);
  const rest = (d) => Object.fromEntries(Object.entries(d).filter(([p]) => !p.startsWith(`${S}/log/`) && p !== `${S}/payments/P-0090`));
  assert.deepStrictEqual(rest(docs), rest(before), 'no member, ledger, deposit or contribution is touched');
  assert.deepStrictEqual(logs('Reason added to a rejected payment'), [`P-0090 BP-0042 R75: Counted twice · Already added by hand: ${NOTE}`]);
  await assert.rejects(add('b', { memberWhy: 'bank' }), /P-0090 has a reason already/);
  assert.strictEqual(savesNothing('adminPaymentWhy', {}), false, 'a call that did not come back may have been saved');
});

/* ---------- what the admin reads ---------- */

const D = new Date('2026-11-30T08:00:00Z'), rejected = (x) => ({ no: 'P-0101', status: 'rejected', decidedBy: 'Admin b', decidedAt: D, ...x });
test('a rejected payment says who, when and why, with the note; without a reason it says so and offers Add Why', () => {
  assert.match(text(rejectedHtml(rejected({ memberWhy: 'bank' }))), /^Rejected by Admin b, .*30 Nov.*: Money not in the bank yet$/);
  assert.match(text(rejectedHtml(rejected({ memberWhy: 'double', sameMoney: 'hand', rejectNote: '<b>Seen</b> once' }))), /: Counted twice \(the money was already added by hand\)\nNote: &lt;b&gt;Seen/);
  assert.match(text(rejectedHtml(rejected({ memberWhy: 'double', sameMoney: 'P-0100' }))), /\(the same money as P-0100\)$/);
  assert.match(text(rejectedHtml(rejected())), /30 Nov.*\. No reason was kept\.$/);
  assert.match(text(rejectedHtml(rejected({ rejectReason: 'Old words' }))), /: Old words$/);
  assert.match(text(rejectedHtml(rejected({ rejectReason: 'Old words', memberWhy: 'slip', whyAdded: { by: 'Admin a', at: D } }))), /: Slip not readable\nOld note: Old words\nReason added by Admin a, /);
  // Claude's accepted proposal: its words, only while that is the rejection that stands.
  const c = { what: 'a copy of P-0100 (the same slip)', at: D };
  assert.match(text(rejectedHtml(rejected({ memberWhy: 'double', declined: c }))), /\nNote: a copy of P-0100 \(the same slip\)$/);
  assert.doesNotMatch(rejectedHtml(rejected({ memberWhy: 'bank', declined: { ...c, at: ago(90) } })), /a copy of/);
  assert.strictEqual(rejectedHtml({ status: 'confirmed', rejectNote: 'x' }), '');
  assert.deepStrictEqual([rejected(), rejected({ rejectReason: 'x' }), rejected({ memberWhy: 'bank' }), { status: 'undone' }].map(noReason), [true, true, false, false]);
});

test('an undone payment also says what the member reads, when that is something else; a withdrawn one says which money it was', () => {
  const u = (x) => text(undoneWho({ status: 'undone', undoneBy: 'Admin b', undoneAt: D, ...x }));
  assert.match(u({ undoneReason: 'Not on the bank statement', memberWhy: 'someone' }), /: Not on the bank statement\nThe member reads: "This money belongs to someone else\."$/);
  for (const [undoneReason, memberWhy] of [['Not on the bank statement', 'bank'], ['Same money as P-0100', 'double'], ['Recorded for the wrong member', 'someone'], ['Recorded twice', 'double'], ['The amount is wrong', 'amount'], ['Anything', ''], ['Anything', undefined]])
    assert.doesNotMatch(u({ undoneReason, memberWhy }), /The member reads/, undoneReason);
  assert.match(u({ undoneReason: 'The bank took the money back', memberWhy: 'other', undonePair: 'P-0100' }), /\(the same money as P-0100\)\nThe member reads: "An admin will contact you\."/);
  assert.match(text(withdrawnWho({ withdrawn: { by: 'Admin a', at: D, why: 'Recorded by mistake' }, sameMoney: 'hand' })), /^Withdrawn by Admin a, .*: Recorded by mistake \(the money was already added by hand\)\. The member does not see it\.$/);
});

test('the payment number as an admin types it, or nothing', () => {
  for (const t of ['P-0101', 'p0101', 'P 101', '101', ' p-101 ']) assert.deepStrictEqual(sameFrom(t), { same: 'P-0101' }, t);
  assert.deepStrictEqual([sameFrom(''), sameFrom('x', true)], [{ same: '' }, { same: 'hand' }]);
  for (const t of ['BP-0042', 'the one before', 'P-']) assert.match(sameFrom(t).error, /or leave it empty/, t);
});

test('Credit History: money added by hand says by whom and why; every other line is as it was', () => {
  const c = (amount, reason, x) => ({ amount, reason, by: 'Admin b', at: 1, ...x });
  assert.strictEqual(creditWords(c(75, 'Advance payments')), 'Added by hand by Admin b: Advance payments');
  for (const e of [c(-75, 'Used for L-0001', { by: 'The app' }), c(-75, 'Added by mistake'), c(75, 'Paid 1 contribution in advance (P-0457)', { ref: 'P-0457' }), c(35, 'Paid R35 in advance (more than due on P-0458)'), c(75, 'L-0001 owed again: it was paid from P-0456, now undone', { ref: 'P-0456' }),
    c(30, 'Given back: help to finish L-0002 (C-0001)'), c(30, 'Help to finish L-0002 (C-0001), moved to L-0003 (C-0002)'), c(20, 'Early help back to money paid ahead (P-0457)'), c(75, 'L-0004 was stopped', { by: 'The app' })]) {
    assert.ok(!addedByHand(e), e.reason); assert.strictEqual(creditWords(e), e.reason);
  }
  // The two places on the server that sort these lines agree: the payment's warnings, and what the member reads.
  for (const e of [c(75, 'Advance payments'), c(150, 'Advance payment R150'), c(75, 'Paid twice on the statement', { ref: 'slip 4' })]) assert.ok(addedByHand(e) && byHand(e) && memberCreditLine(e).reason === 'Added by an admin', e.reason);
});

test('the member\'s page uses them, and Add Why is for a different full admin than the member', () => {
  const src = readFileSync(new URL('../../web/admin/members.js', import.meta.url), 'utf8');
  assert.match(src, /undoneHtml\(p\) \+ rejectedHtml\(p\) \+ withdrawnHtml\(p\)/);
  assert.match(src, /full\(\) && !own && noReason\(p\) \? `<button type="button" class="btn alt sm" data-addwhy=/);
  assert.match(src, /esc\(creditWords\(c\)\)/);
  assert.match(src, /run\('adminPaymentWhy', \{ no, \.\.\.got \}/);
  assert.match(readFileSync(new URL('../../web/admin/super.js', import.meta.url), 'utf8'), /memberWhy: got\.memberWhy, \.\.\.\(got\.sameAs \? \{ sameAs: got\.sameAs \} : \{\}\)/);
});

// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.70.0: the BP number as the bank reference. Who sees Home's card (BP there or not, cash, a buddy, the last two had it, no line yet,
// one line for several members), that the member never receives a bank line's words, the admins' list with its counts, the share of
// lines with a BP number, the phone's "Got it", the WhatsApp text and the member translations. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import { memberTip, remindList, bpShare, tiesOf, refHasBp, verdict, monthsOf, TIP_DAYS } from '../../supabase/functions/api/lib/reftip.js';
import { memberRefTip, adminRefTips } from '../../supabase/functions/api/lib/adminreftip.js';
import { askFor, plan, remember, shown } from '../../web/member/reftip.js';
import { refMsg, shareLine, shareCount, rowLine } from '../../web/admin/remindmsg.js';

const DAY = 864e5, NOW = Date.UTC(2026, 11, 20, 10), day = (d) => new Date(NOW - d * DAY + 2 * 36e5).toISOString().slice(0, 10);
// Invented bank texts: a name only, a BP number, cash, a cellphone number (never read as a BP number).
const NAME = 'Payment Received: T Madeup', WITH = 'Payment Received: Bp 0001 T Madeup', CASH = 'Cash Deposit: Atm Madeup', CELL = 'Payment Received: 0821234567 T Madeup';
const pay = (no, d, x = {}) => ({ no, bp: 'BP-0001', status: 'confirmed', method: 'EFT', paidOn: day(d), receivedAt: new Date(NOW - d * DAY), ...x });
const tie = (no, d, desc, x = {}) => ({ key: `L${no.slice(2).padStart(16, '0')}`, d: day(d), desc, payNos: [no], bp: 'BP-0001', ...x });
const tip = (payments, lines, deposits = []) => memberTip({ payments, ties: tiesOf(lines, deposits), now: NOW });

test('the BP reader: a BP number, "Bp 0001" and a bare "(0075)" count; a name, cash or a cellphone number does not', () => {
  assert.deepStrictEqual([WITH, 'Ref BP-0042', 'Payment Received: (0075)', NAME, CASH, CELL].map(refHasBp), [true, true, true, false, false, false]);
});

test('Home card: shown when the newest confirmed bank payment came in with no BP number in the reference', () => {
  assert.deepStrictEqual(tip([pay('P-0002', 3), pay('P-0001', 20)], [tie('P-0002', 3, NAME), tie('P-0001', 20, WITH)]), { show: true, no: 'P-0002' });
  // An old line from before 2.56.0, kept as a deposit, counts the same.
  assert.deepStrictEqual(tip([pay('P-0002', 3)], [], [{ id: 'd1', date: day(3), desc: NAME, payNo: 'P-0002', status: 'assigned', bp: 'BP-0001' }]), { show: true, no: 'P-0002' });
});

test('Home card: not shown when the BP number was there, for cash, a buddy, a shared line, no line yet, or an old payment', () => {
  const no = { show: false };
  assert.deepStrictEqual(tip([pay('P-0002', 3)], [tie('P-0002', 3, WITH)]), no, 'BP present');
  assert.deepStrictEqual(tip([pay('P-0002', 3, { method: 'Cash to an admin' })], [tie('P-0002', 3, NAME)]), no, 'cash to an admin');
  assert.deepStrictEqual(tip([pay('P-0002', 3, { method: 'Cash deposit' })], []), no, 'cash deposit');
  assert.deepStrictEqual(tip([pay('P-0002', 3, { method: 'Bank deposit' })], [tie('P-0002', 3, CASH)]), no, 'a cash line');
  assert.deepStrictEqual(tip([pay('P-0002', 3, { buddy: 'Zanele Helper' })], [tie('P-0002', 3, NAME)]), no, 'a buddy paid it (the buddy page gives the reference)');
  assert.deepStrictEqual(tip([pay('P-0002', 3)], [tie('P-0002', 3, NAME, { how: 'split', shares: [] })]), no, 'one line split across members');
  assert.deepStrictEqual(tip([pay('P-0002', 3)], [tie('P-0002', 3, NAME, { payNos: ['P-0002', 'P-0900'] })]), no, 'a line that also holds a payment not of this member');
  assert.deepStrictEqual(tip([pay('P-0002', 3), pay('P-0001', 20)], [tie('P-0001', 20, NAME)]), no, 'the newest payment has no bank line yet: never judged on an older one');
  assert.deepStrictEqual(tip([pay('P-0002', TIP_DAYS + 5)], [tie('P-0002', TIP_DAYS + 5, NAME)]), no, 'too long ago');
  assert.deepStrictEqual(tip([pay('P-0002', 3, { status: 'to-check' })], [tie('P-0002', 3, NAME)]), no, 'not confirmed yet');
  assert.deepStrictEqual(tip([], []), no);
});

test('Home card: the last two payments had the BP number: no card, even with an older one without it', () => {
  const p = [pay('P-0003', 2), pay('P-0002', 9), pay('P-0001', 30)], l = [tie('P-0003', 2, WITH), tie('P-0002', 9, WITH), tie('P-0001', 30, NAME)];
  assert.deepStrictEqual(tip(p, l), { show: false });
  // A bank payment whose items were partly paid from money paid ahead (paidByCredit) is still a bank payment.
  assert.deepStrictEqual(tip([pay('P-0004', 1, { paidByCredit: ['L-0004'] })], [tie('P-0004', 1, NAME)]), { show: true, no: 'P-0004' });
});

test('the member call answers only yes or no and the BP number: never a bank line\'s words, a payer\'s name or an account', async () => {
  const S = 'societies/demo', secret = 'Payment Received: Acc ...4321 Zodwa Payer Fnb';
  const docs = {
    [`${S}/members/BP-0001`]: { bp: 'BP-0001', name: 'Thandi Madeup', status: 'active' },
    [`${S}/payments/P-0002`]: pay('P-0002', 3), [`${S}/payments/P-0007`]: { ...pay('P-0007', 1), bp: 'BP-0002' },
    [`${S}/statementLines/L0000000000000002`]: tie('P-0002', 3, secret),
    [`${S}/statementLines/L0000000000000007`]: { ...tie('P-0007', 1, WITH), bp: 'BP-0002' },
  };
  env.db = memDb(docs);
  const me = (bp) => ({ auth: { uid: 'm', token: { role: 'member', sid: 'demo', bp } }, data: {} });
  const r = await memberRefTip(me('BP-0001'));
  assert.deepStrictEqual(r, { show: true, bp: 'BP-0001', no: 'P-0002' });
  assert.ok(!/Zodwa|Payer|4321|Fnb|Received/.test(JSON.stringify(r)));
  assert.deepStrictEqual(await memberRefTip(me('BP-0002')), { show: false, bp: 'BP-0002' }, 'each member reads only their own lines');
  await assert.rejects(memberRefTip({ auth: { token: { role: 'member', sid: 'demo', bp: 'BP-0001', viewAs: true } }, data: {} }), /read only/);
});

test('admins: who to remind, with counts for the last 3 months, newest without it first; cash, buddies and members who left are not listed', () => {
  const members = [{ bp: 'BP-0001', name: 'Thandi', surname: 'One', cell: '0720000001', status: 'active' }, { bp: 'BP-0002', name: 'Sipho', surname: 'Two', cell: '0720000002', status: 'active' },
    { bp: 'BP-0003', name: 'Left', surname: 'Three', status: 'left' }, { bp: 'BP-0004', name: 'Cash', surname: 'Four', status: 'active' }, { bp: 'BP-0005', name: 'Always', surname: 'Five', status: 'active' }];
  const p = (no, bp, d, x) => ({ ...pay(no, d, x), bp });
  const payments = [p('P-0011', 'BP-0001', 5), p('P-0012', 'BP-0001', 20), p('P-0013', 'BP-0001', 40), p('P-0014', 'BP-0001', 200),
    p('P-0021', 'BP-0002', 4), p('P-0022', 'BP-0002', 30), p('P-0031', 'BP-0003', 6), p('P-0041', 'BP-0004', 7, { method: 'Cash deposit' }), p('P-0042', 'BP-0004', 8, { buddy: 'A Buddy' }),
    p('P-0051', 'BP-0005', 3)];
  const t = (no, bp, d, desc) => ({ ...tie(no, d, desc), bp });
  const lines = [t('P-0011', 'BP-0001', 5, NAME), t('P-0012', 'BP-0001', 20, WITH), t('P-0013', 'BP-0001', 40, NAME), t('P-0014', 'BP-0001', 200, NAME),
    t('P-0021', 'BP-0002', 4, WITH), t('P-0022', 'BP-0002', 30, NAME), t('P-0031', 'BP-0003', 6, NAME), t('P-0041', 'BP-0004', 7, NAME), t('P-0042', 'BP-0004', 8, NAME), t('P-0051', 'BP-0005', 3, WITH)];
  const rows = remindList({ members, payments, ties: tiesOf(lines, []), now: NOW });
  assert.deepStrictEqual(rows.map((r) => [r.bp, r.lines, r.without, r.lastHad]), [['BP-0001', 3, 2, false], ['BP-0002', 2, 1, true]]);
  assert.deepStrictEqual(Object.keys(rows[0]).sort(), ['bp', 'c', 'lastHad', 'lines', 'n', 's', 'without'], 'no line words in a row');
  assert.strictEqual(rowLine(rows[0]), '2 of 3 payments without the BP number');
  assert.strictEqual(rowLine({ lines: 1, without: 1, lastHad: false }), '1 of 1 payment without the BP number');
  assert.strictEqual(rowLine(rows[1]), '1 of 2 payments without the BP number · the last one had it');
});

test('the share of money-in bank lines with a BP number, this month and last month', () => {
  assert.deepStrictEqual(monthsOf(NOW), { now: '2026-12', before: '2026-11' });
  assert.deepStrictEqual(monthsOf(Date.UTC(2027, 0, 3)), { now: '2027-01', before: '2026-12' });
  const l = (d, desc, inn = 75) => ({ d, desc, in: inn });
  const s = bpShare([l('2026-12-02', WITH), l('2026-12-03', NAME), l('2026-12-04', CASH), l('2026-12-05', 'Bp 12 Madeup'), l('2026-12-06', WITH, 0),
    l('2026-11-20', WITH), l('2026-11-21', NAME), l('2026-10-01', WITH)], NOW);
  assert.deepStrictEqual(s, { now: { month: '2026-12', lines: 4, bp: 2, pct: 50 }, before: { month: '2026-11', lines: 2, bp: 1, pct: 50 } });
  assert.strictEqual(shareLine({ now: { pct: 62 }, before: { pct: 58 } }), 'BP in reference: 62% this month (was 58% last month).');
  assert.strictEqual(shareLine({ now: { pct: 62 }, before: { pct: null } }), 'BP in reference: 62% this month.');
  assert.strictEqual(shareLine({ now: { pct: null }, before: { pct: 58 } }), 'BP in reference: no bank lines saved for this month yet (was 58% last month).');
  assert.match(shareCount(s), /^Money-in bank lines saved so far: 4 this month, 2 last month\./);
});

test('the admins\' call: full admins only; rows and the share, no line words', async () => {
  const S = 'societies/demo', A = 'a@test.local', L = 'l@test.local';
  const today = new Date(Date.now() + 2 * 36e5).toISOString().slice(0, 10);
  const docs = {
    [S]: { name: 'Demo', popiaVersion: '2' },
    [`${S}/admins/${A}`]: { email: A, name: 'Admin A', role: 'full', popia: { version: '2' } },
    [`${S}/admins/${L}`]: { email: L, name: 'Admin L', role: 'limited', popia: { version: '2' } },
    [`${S}/members/BP-0001`]: { bp: 'BP-0001', name: 'Thandi', surname: 'One', cell: '0720000001', status: 'active', family: [{ name: 'Not needed' }] },
    [`${S}/payments/P-0011`]: { no: 'P-0011', bp: 'BP-0001', status: 'confirmed', method: 'EFT', paidOn: today },
    [`${S}/statementLines/L0000000000000011`]: { key: 'L0000000000000011', d: today, desc: 'Payment Received: Zodwa Payer', payNos: ['P-0011'], bp: 'BP-0001' },
    [`${S}/bankLines/L0000000000000011`]: { key: 'L0000000000000011', d: today, desc: 'Payment Received: Zodwa Payer', in: 75 },
  };
  env.db = memDb(docs);
  const as = (email) => ({ auth: { token: { email, email_verified: true } }, data: { sid: 'demo' } });
  await assert.rejects(adminRefTips(as(L)));
  const r = await adminRefTips(as(A));
  assert.deepStrictEqual(r.rows.map((x) => [x.bp, x.n, x.c, x.lines, x.without]), [['BP-0001', 'Thandi', '0720000001', 1, 1]]);
  assert.strictEqual(r.share.now.lines, 1);
  assert.ok(!/Zodwa|Payer|Not needed/.test(JSON.stringify(r)));
});

test('the phone asks only after a bank payment, keeps the answer 12 hours, and "Got it" lasts until a newer payment without it', () => {
  const p = (no, paidOn, method = 'EFT', x = {}) => ({ no, paidOn, method, status: 'confirmed', ...x });
  assert.strictEqual(askFor([p('P-0002', '2026-12-10', 'Cash to an admin'), p('P-0001', '2026-12-01')]), '', 'the newest was cash: nothing to ask');
  assert.strictEqual(askFor([p('P-0001', '2026-12-01'), p('P-0002', '2026-12-10', 'EFT', { status: 'to-check' })]), 'P-0001');
  assert.strictEqual(askFor([p('L-0004', '2026-12-12', undefined, { credit: true }), p('P-0001', '2026-12-01')]), 'P-0001', 'a row for money paid ahead is not a payment');
  assert.strictEqual(askFor([]), '');
  const T = 1e12;
  assert.strictEqual(plan(null, 'BP-0001', ''), 'none');
  assert.strictEqual(plan(null, 'BP-0001', 'P-0001', T), 'ask');
  let k = remember(null, 'BP-0001', 'P-0001', { show: true, no: 'P-0001' }, T);
  assert.strictEqual(plan(k, 'BP-0001', 'P-0001', T + 36e5), 'show');
  assert.strictEqual(plan(k, 'BP-0002', 'P-0001', T + 36e5), 'ask', 'another member on this phone');
  assert.strictEqual(plan(k, 'BP-0001', 'P-0001', T + 13 * 36e5), 'ask', 'asked again after 12 hours');
  k = { ...k, ok: 'P-0001' }; // Got it
  assert.strictEqual(plan(k, 'BP-0001', 'P-0001', T + 36e5), 'hide');
  k = remember(k, 'BP-0001', 'P-0001', { show: true, no: 'P-0001' }, T + 13 * 36e5);
  assert.ok(!shown(k), 'the same payment stays hidden after asking again');
  k = remember(k, 'BP-0001', 'P-0004', { show: true, no: 'P-0004' }, T + 50 * 36e5);
  assert.ok(shown(k), 'a newer payment without the BP number shows it again');
});

test('the WhatsApp reminder: warm, private, the member\'s own BP number and where Pay shows it', () => {
  const m = refMsg({ name: 'Made Up Society', memberUrl: 'https://member.test.local/' }, { n: 'thandi madeup', bp: 'BP-0001' });
  assert.strictEqual(m, 'Sawubona Thandi. A small request from Made Up Society: when you pay, please type *BP-0001* as the reference. It lets us find your payment in the bank straight away.\n\nPay in the app shows your reference with a Copy button: https://member.test.local/?go=pay\n\nThank you! Izandla Ziyagezana.');
  assert.ok(!/claim|payout|cover|insurance|guarantee|fraud/i.test(m));
});

test('Home\'s sentence is in every member language, with {bp} kept', async () => {
  const en = 'Please use {bp} as the reference when you pay. It lets us find your payment in the bank straight away.';
  for (const code of ['zu', 'xh', 'st', 'tn']) {
    const d = (await import(`../../web/member/lang/${code}.js`)).default;
    assert.ok(d[en] && d[en].includes('{bp}'), `${code}: the card's sentence`);
    assert.ok(d['Got it'] && d['Copy {what}'].includes('{what}'), `${code}: Got it and Copy {what}`);
  }
});

test('verdict keeps the reasons apart (for the list and the card)', () => {
  const t = tiesOf([tie('P-0001', 1, NAME)], []);
  assert.strictEqual(verdict(pay('P-0001', 1), t), 'none');
  assert.strictEqual(verdict(pay('P-0009', 1), t), 'noline');
  assert.strictEqual(verdict(pay('P-0001', 1, { method: 'Cash to an admin' }), t), 'cash');
  assert.strictEqual(verdict(pay('P-0001', 1, { buddy: 'x' }), t), 'buddy');
  // A note only, or a line that is not a bank line (pay-P-… keys), is no tie.
  assert.deepStrictEqual(tiesOf([{ key: 'pay-P-0001', payNos: ['P-0001'] }, { key: 'L1', payNos: [] }], [{ status: 'open', payNo: '' }]), []);
});

// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Paying a family in parts (2.20.0): the limits, R300 kept back, at most 3 payments, the final part, the changed-account lock,
// progress never less a part, the thank-you only after the final part, the ledger check, and the bank confirmation letter.
// Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import * as P from '../../supabase/functions/api/lib/parts.js';
import * as L from '../../supabase/functions/api/lib/ledger.js';
import { onwardLate } from '../../supabase/functions/api/lib/checks.js';
import { memberRequestView, requestStatusText, PART_SENT_TEXT } from '../../supabase/functions/api/lib/rules.js';
import { cleanSuggest } from '../../supabase/functions/api/lib/robotread.js';
import { holderFits } from '../../supabase/functions/api/lib/names.js';
import zu from '../../web/member/lang/zu.js';
import xh from '../../web/member/lang/xh.js';
import st from '../../web/member/lang/st.js';
import tn from '../../web/member/lang/tn.js';

const D = (s) => new Date(s);
const DAY = 864e5;
const part = (n, amount, extra = {}) => ({ n, amount, paidAt: D(`2026-12-0${n + 1}T10:00:00Z`), account: 'Sample Bank 62000004417', bankRef: `REF ${n}`, ...extra });

test('can be paid now = min(R15,000, collected) − already paid − R300 on an early part', () => {
  const r = P.partRoom({ collected: 4800, limit: 15000, paid: 0, count: 0, ended: false });
  assert.deepStrictEqual([r.cap, r.keep, r.room, r.final, r.next, r.can], [4800, 300, 4500, false, 1, true]);
  const r2 = P.partRoom({ collected: 9000, limit: 15000, paid: 4500, count: 1, ended: false });
  assert.deepStrictEqual([r2.room, r2.next, r2.can], [4200, 2, true]);
  // Over the limit: never more than R15,000 in all.
  const fin = P.partRoom({ collected: 16200, limit: 15000, paid: 8700, count: 2, ended: true });
  assert.deepStrictEqual([fin.cap, fin.keep, fin.room, fin.final, fin.next, fin.can], [15000, 0, 6300, true, 3, true]);
});

test('an early part is at least R2,000; the final part has no minimum', () => {
  const small = P.partRoom({ collected: 2200, limit: 15000, paid: 0, count: 0, ended: false });
  assert.deepStrictEqual([small.room, small.can, small.why], [1900, false, 'small']);
  const early = P.partRoom({ collected: 6000, limit: 15000, paid: 0, count: 0, ended: false });
  assert.match(P.partAmountError(1999, early), /at least R2000/);
  assert.match(P.partAmountError(5701, early), /at most R5700: R6000 was collected .* R300 is kept back/);
  assert.strictEqual(P.partAmountError(5700, early), '');
  assert.match(P.partAmountError(2500.5, early), /whole rands/);
  const fin = P.partRoom({ collected: 6000, limit: 15000, paid: 5700, count: 1, ended: true });
  assert.deepStrictEqual([fin.room, fin.can], [300, true]);
  assert.strictEqual(P.partAmountError(300, fin), '', 'the final part can be small');
  assert.match(P.partAmountError(301, fin), /final part can be at most R300/);
});

test('at most 3 payments: after two early parts, only the final part', () => {
  const r = P.partRoom({ collected: 12000, limit: 15000, paid: 6000, count: 2, ended: false });
  assert.deepStrictEqual([r.can, r.why, r.room], [false, 'max', 0]);
  const f = P.partRoom({ collected: 12000, limit: 15000, paid: 6000, count: 2, ended: true });
  assert.deepStrictEqual([f.can, f.final, f.next, f.room], [true, true, 3, 6000]);
});

test('everything already paid in parts: nothing to send, two admins finish it', () => {
  const r = P.partRoom({ collected: 6000, limit: 15000, paid: 6000, count: 2, ended: true });
  assert.deepStrictEqual([r.can, r.finish, r.why], [false, true, 'nothing']);
  assert.strictEqual(P.partRoom({ collected: 0, limit: 15000, paid: 0, count: 0, ended: true }).finish, false, 'nothing collected: nothing to finish');
});

test('collection ends at R15,000, 7 days after it opened, or when it is closed', () => {
  const opened = D('2026-12-01T10:00:00Z');
  const at = (days) => opened.getTime() + days * DAY;
  assert.deepStrictEqual(P.collectionEnded({ collected: 9000, limit: 15000, open: true, openedAt: opened, now: at(3) }), { ended: false, why: '', endsMs: at(7) });
  assert.strictEqual(P.collectionEnded({ collected: 15000, limit: 15000, open: true, openedAt: opened, now: at(3) }).why, 'limit');
  assert.strictEqual(P.collectionEnded({ collected: 9000, limit: 15000, open: false, openedAt: opened, now: at(3) }).why, 'closed');
  assert.strictEqual(P.collectionEnded({ collected: 9000, limit: 15000, open: true, openedAt: opened, now: at(7) }).why, 'days');
});

test('what was paid so far, and the last part', () => {
  const r = { parts: [part(1, 4500), part(2, 4200, { proof: { file: 'x.pdf' } })] };
  assert.deepStrictEqual([P.paidSoFar(r), P.lastPart(r).n, P.partsOf({}).length], [8700, 2, 0]);
  assert.deepStrictEqual(P.partsSummary(r), { paid: 8700, count: 2, proofMissing: [1] });
});

test('a changed account is a red flag, and approval stays locked until the claimant confirms it on the phone', () => {
  const r = { parts: [part(1, 4500, { accountKey: 'k1' })] };
  assert.strictEqual(P.accountChangeFlag(r, 'Sample Bank 62000004417', 'k1'), '');
  assert.strictEqual(P.accountChangeFlag(r, 'Other Bank 1100009999', 'k2'), 'Different bank account from part 1 (••••4417)');
  // The bank confirmation letter's account is the account on file, for every part.
  const withLetter = { ...r, bankLetter: { file: 'l.pdf', robotRead: { holder: 'T MOKOENA', bank: 'Sample Bank', last4: '7731' } } };
  assert.strictEqual(P.accountOnFile(withLetter).from, 'letter');
  assert.strictEqual(P.accountChangeFlag(withLetter, 'Sample Bank 62000004417', 'k1'), 'The account is not the one on the bank confirmation letter (••••7731)');
  assert.strictEqual(P.accountChangeFlag({ bankLetter: { file: 'l.pdf', facts: { last4: '7731' } } }, 'Sample Bank 1234 7731'), '');
  assert.strictEqual(P.accountChangeFlag({}, 'Any Bank 12345678'), '', 'nothing on file yet: no flag');
  const p = { accountChange: 'Different bank account from part 1 (••••4417)' };
  assert.strictEqual(P.callLocked(p), true);
  assert.strictEqual(P.callLocked({ ...p, callCheck: { answer: 'no-answer' } }), true);
  assert.strictEqual(P.callLocked({ ...p, callCheck: { answer: 'not-confirmed' } }), true);
  assert.strictEqual(P.callLocked({ ...p, callCheck: { answer: 'confirmed' } }), false);
  assert.strictEqual(P.callLocked({}), false);
});

test('what an admin typed from the letter wins over what the robot read; only the last 4 digits', () => {
  const b = { file: 'l.pdf', robotRead: { holder: 'T MOKOENA', bank: 'Sample', last4: '7731', confidence: 'high' }, facts: { holder: 'THANDI MOKOENA', bank: 'Sample Bank', last4: '7732' } };
  assert.deepStrictEqual(P.letterFacts({ bankLetter: b }), { holder: 'THANDI MOKOENA', bank: 'Sample Bank', last4: '7732', by: 'admin', confidence: '' });
  assert.strictEqual(P.letterFacts({ bankLetter: { file: 'l.pdf' } }), null);
  assert.strictEqual(P.letterFacts({ bankLetter: { file: 'l.pdf', robotRead: { last4: '12345' } } }).last4, '');
});

test('a bank reference is compared without spaces, dashes or capitals', () => {
  assert.strictEqual(P.refKey('capitec pay-77'), P.refKey('CAPITEC PAY 77'));
  assert.notStrictEqual(P.refKey('PAY 77'), P.refKey('PAY 78'));
});

test('progress always counts everything collected: a part paid to the family is never taken off', () => {
  const before = P.progressFigures({ done: 120, total: 300, each: 75 });
  assert.deepStrictEqual(before, { done: 120, total: 300, pct: 40, collected: 9000, of: 22500 });
  // The same figures after a part was paid: progressFigures has no input for parts at all.
  assert.deepStrictEqual(P.progressFigures({ done: 120, total: 300, each: 75, paid: 4500 }), before);
});

test('the thank-you comes only after the final part (or one payment)', () => {
  assert.strictEqual(P.thanksReady({ open: true }), false, 'nothing paid: no thank-you (it used to show R15,000)');
  assert.strictEqual(P.thanksReady({ paidSoFar: 4500, partsPaid: 1 }), false, 'a part only');
  assert.strictEqual(P.thanksReady({ paidSoFar: 9000, paidAmount: 9000 }), true);
});

test('the family sees what was sent so far, when and the last 4 digits; never what is still to come', () => {
  const r = { no: 'C-0020', status: 'approved', person: 'Made Up Person', parts: [part(1, 4500)], paidSoFar: 4500 };
  assert.deepStrictEqual(P.familyPartsView(r), { sent: 4500, lastAt: '2026-12-02T10:00:00.000Z', last4: '4417' });
  const v = memberRequestView(r, null);
  assert.deepStrictEqual([v.sent, v.sentAt, v.last4, v.amount, v.status], [4500, '2026-12-02T10:00:00.000Z', '4417', 0, 'approved']);
  const text = JSON.stringify(v);
  for (const secret of ['62000004417', 'Sample Bank', 'REF 1', 'room', 'collected']) assert.ok(!text.includes(secret), `left out: ${secret}`);
  assert.strictEqual(memberRequestView({ ...r, parts: [] }, null).sent, undefined);
  assert.strictEqual(requestStatusText('approved', r), PART_SENT_TEXT);
  assert.strictEqual(requestStatusText('approved', { ...r, parts: [] }), 'Approved. The payment is being arranged.');
  for (const [name, lang] of Object.entries({ zu, xh, st, tn })) assert.ok(lang[PART_SENT_TEXT], `${name} has the parts sentence`);
});

test('the bank letter on Your requests: when it was added, and whether it can still be changed', () => {
  const r = { no: 'C-0021', status: 'pending', bankLetter: { file: 'societies/x/requests/C-0021/bank-letter-1.pdf', at: D('2026-12-03T08:00:00Z') } };
  const v = memberRequestView(r, null);
  assert.deepStrictEqual([v.letter, v.canLetter], ['2026-12-03T08:00:00.000Z', true]);
  assert.ok(!JSON.stringify(v).includes('bank-letter-1.pdf'), 'never the file');
  assert.strictEqual(memberRequestView({ ...r, status: 'paid' }, null).canLetter, false);
  assert.strictEqual(memberRequestView({ ...r, status: 'rejected' }, null).canLetter, false);
});

test('the ledger: one line per part, each fee with its part; the check counts every part', () => {
  const r = { no: 'C-0022', bp: 'BP-0001', person: 'Made Up Person', callId: 'L-0022', status: 'approved', paidSoFar: 7500,
    parts: [part(1, 4500, { via: { name: 'Admin C' }, fee: 50 }), part(2, 3000)] };
  const at = D('2026-12-04T10:00:00Z');
  const e1 = L.payoutEntry(r, { amount: 4500, bankRef: 'REF 1', by: 'Admin A', at, part: { n: 1, final: false } });
  const f1 = L.payoutFeeEntry(r, { amount: 50, via: 'Admin C', by: 'Admin A', at, part: { n: 1, final: false } });
  const e2 = L.payoutEntry(r, { amount: 3000, bankRef: 'REF 2', by: 'Admin A', at, part: { n: 2, final: false } });
  assert.deepStrictEqual([e1.id, f1.id, e2.id, e1.part, e1.final], ['out-C-0022-p1', 'out-C-0022-p1-fee', 'out-C-0022-p2', 1, false]);
  assert.match(e1.note, /^Part 1 of the support for C-0022 · /);
  assert.ok(L.ledgerCheck([e1, f1, e2], [], [r]).ok);
  assert.deepStrictEqual(L.ledgerCheck([e1, e2], [], [r]).missing, ['out-C-0022-p1-fee']);
  assert.deepStrictEqual(L.ledgerCheck([e1, f1, e2], [], [{ ...r, paidSoFar: 9000 }]).wrong, ['C-0022 parts']);
  // The final part: the request is paid with the total.
  const fin = { ...r, status: 'paid', parts: [...r.parts, part(3, 1500, { final: true })], paidSoFar: 9000, paidAmount: 9000 };
  const e3 = L.payoutEntry(fin, { amount: 1500, bankRef: 'REF 3', by: 'Admin B', at, part: { n: 3, final: true } });
  assert.match(e3.note, /^Final part of the support for C-0022/);
  assert.ok(L.ledgerCheck([e1, f1, e2, e3], [], [fin]).ok);
  assert.deepStrictEqual(L.ledgerCheck([e1, f1, e2, e3, { id: 'out-C-0022', dir: 'out', kind: 'payout', amount: 9000 }], [], [fin]).extra, ['out-C-0022'], 'no one-line entry for a request paid in parts');
  // A request paid before 2.20.0 keeps its one line.
  const old = { no: 'C-0001', status: 'paid', paidAmount: 15000 };
  assert.ok(L.ledgerCheck([L.payoutEntry(old, { amount: 15000, bankRef: 'OLD', at })], [], [old]).ok);
});

test('proof missing a week after a part paid through an admin is on the list, per part', () => {
  const now = D('2026-12-20T10:00:00Z').getTime();
  const r = { no: 'C-0023', status: 'approved', parts: [part(1, 4500, { via: { name: 'Admin C' } }), part(2, 3000, { via: { name: 'Admin C' }, proof: { file: 'p.pdf' } })] };
  assert.deepStrictEqual(onwardLate([r], now).map((x) => [x.no, x.part, x.final, x.amount]), [['C-0023', 1, false, 4500]]);
  const old = { no: 'C-0002', status: 'paid', paidVia: { name: 'Admin C' }, paidAt: D('2026-12-01T10:00:00Z'), paidAmount: 9000 };
  assert.deepStrictEqual(onwardLate([old], now).map((x) => [x.no, x.part]), [['C-0002', 0]], 'one payment as before');
});

test('the robot reads a bank letter: the holder, the bank and the last 4 digits only', () => {
  const r = cleanSuggest('bankletter', { holder: 'MRS T G MOKOENA', bank: 'Sample Bank', last4: '77 31', account: '62000007731' });
  assert.deepStrictEqual(r.fields, { holder: 'MRS T G MOKOENA', bank: 'Sample Bank', last4: '7731' });
  assert.deepStrictEqual(r.dropped, ['account']);
  const out = JSON.stringify(cleanSuggest('bankletter', { holder: 'MRS T G MOKOENA', bank: 'Sample Bank', last4: '7731', account: '62000007731' }));
  assert.ok(out.includes('7731') && !out.includes('62000007731'), 'never the whole account number');
  assert.throws(() => cleanSuggest('bankletter', { last4: '62000007731' }), /last 4 digits/);
});

test('the account holder on the letter fits the claimant or the member (titles, initials, surname first)', () => {
  const people = ['Thandi Grace Mokoena', 'Sipho Dlamini'];
  assert.strictEqual(holderFits('MRS T G MOKOENA', people), true);
  assert.strictEqual(holderFits('MOKOENA THANDI', people), true);
  assert.strictEqual(holderFits('Mr S Dlamini', people), true);
  assert.strictEqual(holderFits('T Dlamini', people), false, 'the surname fits, the initial does not');
  assert.strictEqual(holderFits('J Mokoena', people), false);
  assert.strictEqual(holderFits('Peter Nkosi', people), false);
  assert.strictEqual(holderFits('MOKOENA', people), false, 'a surname alone is not enough');
});

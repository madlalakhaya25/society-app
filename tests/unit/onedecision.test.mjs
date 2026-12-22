// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// One admin, one decision (2.6.0): the claim on a payment, what stops a confirm (possible doubles, the same file or slip, paid
// ahead within 3 days) and what never does (a picture fingerprint alone). Pure rules only; made-up data.
import test from 'node:test';
import assert from 'node:assert';
import * as r from '../../supabase/functions/api/lib/rules.js';
import { heldNote } from '../../supabase/functions/api/lib/confirmgate.js';

const T0 = Date.parse('2026-12-05T10:00:00Z'), MIN = 60e3, H = 36e5;
const at = (ms) => ({ $date: new Date(ms).toISOString() });
const pay = (no, extra = {}) => ({ no, bp: 'BP-0104', amount: 75, items: ['L-0002'], status: 'to-check', paidOn: '2026-12-05', receivedAt: at(T0), ...extra });

test('the claim: free, mine, another admin for 10 minutes, then anyone may take it', () => {
  const c = { by: 'Ntombi', email: 'n@test.local', at: at(T0) };
  assert.strictEqual(r.claimState(null, 'k@test.local', T0), 'free');
  assert.strictEqual(r.claimState({ by: 'x' }, 'k@test.local', T0), 'free', 'no email: no claim');
  assert.strictEqual(r.claimState(c, 'n@test.local', T0 + 30 * MIN), 'mine', 'always mine, also after 10 minutes');
  assert.strictEqual(r.claimState(c, 'k@test.local', T0 + 9 * MIN), 'other');
  assert.strictEqual(r.claimState(c, 'k@test.local', T0 + 10 * MIN), 'lapsed', 'a mark from before 2.6.0 lasts 10 minutes from when it was made');
  assert.strictEqual(r.claimState({ ...c, until: at(T0 + 4 * MIN) }, 'k@test.local', T0 + 5 * MIN), 'lapsed', 'a stored end counts');
  assert.strictEqual(r.LEGACY_CLAIM_MIN, 10);
});

test('claimBlock: says who has it and for how long; nothing when it is free, mine or ran out', () => {
  const p = pay('P-0700', { checking: { by: 'Ntombi', email: 'n@test.local', at: at(T0), until: at(T0 + 10 * MIN) } });
  assert.strictEqual(r.claimBlock('k@test.local', p, T0 + 3 * MIN), 'Ntombi is checking this payment (since 3 min). Ask them, or wait 7 min: then you can take it over.');
  assert.strictEqual(r.claimBlock('n@test.local', p, T0 + 3 * MIN), '');
  assert.strictEqual(r.claimBlock('k@test.local', p, T0 + 11 * MIN), '');
  assert.strictEqual(r.claimBlock('k@test.local', pay('P-0701'), T0), '');
});

test('aheadNow: in advance, more than R5 kept as credit, or paying what is already paid', () => {
  assert.ok(r.aheadNow(pay('P-1', { items: ['ADV1'] })));
  assert.ok(r.aheadNow(pay('P-1', { plan: { credit: 75 } })));
  assert.ok(!r.aheadNow(pay('P-1', { plan: { credit: 5 } })), 'a round-up is not money paid ahead');
  assert.ok(r.aheadNow(pay('P-1'), { calls: { 'L-0002': 'paid' } }), 'L-0002 already paid: this money would become credit');
  assert.ok(!r.aheadNow(pay('P-1'), { calls: { 'L-0001': 'paid' } }));
  assert.ok(r.aheadNow(pay('P-1', { items: ['REG'] }), { regFee: { status: 'paid' } }));
  assert.ok(r.aheadNow(pay('P-1', { status: 'confirmed', applied: { credit: 75 } })));
  assert.ok(!r.aheadNow(pay('P-1', { status: 'confirmed', applied: { credit: 0 } })));
});

test('secondPayments: earlier, the same member, R5 either way, within 3 days; never later ones', () => {
  const p = pay('P-0710', { items: ['ADV1'], receivedAt: at(T0) });
  const list = [
    pay('P-0701', { amount: 75, receivedAt: at(T0 - 60 * H) }),
    pay('P-0702', { amount: 80, receivedAt: at(T0 - 2 * H) }),
    pay('P-0703', { amount: 81, receivedAt: at(T0 - 2 * H) }),
    pay('P-0704', { receivedAt: at(T0 - 80 * H), paidOn: '2026-11-30' }),
    pay('P-0705', { bp: 'BP-0105', receivedAt: at(T0 - H) }),
    pay('P-0706', { status: 'rejected', receivedAt: at(T0 - H) }),
    pay('P-0711', { receivedAt: at(T0 + H) }),
    pay('P-0707', { receivedAt: null, paidOn: '2026-12-03' }),
  ];
  assert.deepStrictEqual(r.secondPayments(p, list).map((x) => x.no).sort(), ['P-0701', 'P-0702', 'P-0707']);
  assert.strictEqual(r.SECOND_DAYS, 3);
});

test('L-0001 then L-0002 a day apart (two deaths) is a possible double, never a "second payment"', () => {
  const first = pay('P-0720', { items: ['L-0001'], status: 'confirmed', applied: { credit: 0 }, receivedAt: at(T0 - 30 * H), paidOn: '2026-12-04' });
  const p = pay('P-0721', { items: ['L-0002'], plan: { credit: 0 } });
  const s = r.doubleStops(p, { mine: [first, p], member: { calls: { 'L-0001': 'paid' } } });
  assert.deepStrictEqual(s.map((x) => [x.no, x.kinds, x.line]), [['P-0720', ['double'], false]], 'decided on the Doubles page with one tap, no bank line');
  // Three days apart and a different paid-on date: nothing at all.
  const far = pay('P-0722', { items: ['L-0002'], plan: { credit: 0 }, receivedAt: at(T0 + 50 * H), paidOn: '2026-12-07' });
  assert.deepStrictEqual(r.doubleStops(far, { mine: [first, far], member: { calls: { 'L-0001': 'paid' } } }), []);
});

test('doubleStops: the later copy waits; the earlier one is never stopped by it', () => {
  const a = pay('P-0730', { receivedAt: at(T0 - H) }), b = pay('P-0731', { items: ['ADV1'], plan: { credit: 75 } });
  const ctx = { mine: [a, b], member: {} };
  assert.deepStrictEqual(r.doubleStops(b, ctx).map((x) => [x.no, x.kinds.sort(), x.line]), [['P-0730', ['double', 'second'], true]]);
  assert.deepStrictEqual(r.doubleStops(a, ctx), [], 'the first one can be confirmed');
  assert.deepStrictEqual(r.doubleStops(b, { ...ctx, done: new Set(['P-0730+P-0731']) }), [], '"Both are real" frees it');
  assert.deepStrictEqual(r.doubleStops(b, { ...ctx, mine: [{ ...a, status: 'rejected' }, b] }), [], 'rejecting the other frees it');
  assert.deepStrictEqual(r.doubleStops(b, { ...ctx, mine: [{ ...a, status: 'undone' }, b] }), [], 'undoing the other frees it');
  // The same moment (seeded together): the lower number counts as first.
  const c = pay('P-0740'), d = pay('P-0741');
  assert.deepStrictEqual([r.doubleStops(c, { mine: [c, d] }).length, r.doubleStops(d, { mine: [c, d] }).length], [0, 1]);
});

test('doubleStops: the same file or slip on another member stops it; a picture fingerprint alone never does', () => {
  const other = pay('P-0750', { bp: 'BP-0200', fileHash: 'f1', phash: 'aaaaaaaaaaaaaaaa', receivedAt: at(T0 - H), proofRead: { amounts: [75], dates: ['2026-12-05'], times: ['09:10'] } });
  const p = pay('P-0751', { fileHash: 'f2', phash: 'aaaaaaaaaaaaaaab', checks: 'Slip picture looks like P-0750 (BP-0200, R75)' });
  assert.deepStrictEqual(r.doubleStops(p, { mine: [p], sameFile: [], linked: [other] }), [], 'near picture and a note in checks: never a stop');
  const sameFile = { ...p, fileHash: 'f1' };
  assert.deepStrictEqual(r.doubleStops(sameFile, { mine: [sameFile], sameFile: [other, sameFile] }).map((x) => [x.no, x.bp, x.kinds]), [['P-0750', 'BP-0200', ['file']]]);
  const slip = { ...p, doubles: [{ no: 'P-0750', slip: true }] };
  assert.deepStrictEqual(r.doubleStops(slip, { mine: [slip], linked: [other] }).map((x) => [x.no, x.kinds]), [['P-0750', ['slip']]]);
  const text = r.doubleStopText('P-0751', r.doubleStops(slip, { mine: [slip], linked: [other] }));
  assert.match(text, /^P-0751 may be the same money as P-0750 \(BP-0200, R75: same slip\)\. Decide on the Doubles page first/);
  assert.doesNotMatch(text, /bank line/);
});

test('a member upload that looks like a double is held (a note), never refused', () => {
  const first = pay('P-0760', { receivedAt: at(T0 - H) });
  const draft = { bp: 'BP-0104', amount: 75, paidOn: '2026-12-05', items: ['ADV1'], plan: { credit: 75 }, status: 'to-check', receivedAt: new Date(T0) };
  const held = heldNote(r.doubleStops(draft, { mine: [first] }));
  assert.deepStrictEqual([held.pairs, held.kinds.sort(), held.line], [['P-0760'], ['double', 'second'], true]);
  assert.strictEqual(heldNote([]), null);
});

test('the robot still counts as the owner: confirmBlock is unchanged', () => {
  assert.match(r.confirmBlock('owner@test.local', { recordedBy: 'owner@test.local', recordedVia: 'robot:claude' }), /Claude recorded this payment for you/);
  assert.strictEqual(r.pairKey('P-0802', 'P-0801'), 'P-0801+P-0802');
});

test('the admin who changed the amount of a payment cannot confirm it', () => {
  assert.match(r.confirmBlock('a@test.local', { amountFixedBy: { byEmail: 'a@test.local' } }), /changed the amount/);
  assert.strictEqual(r.confirmBlock('b@test.local', { amountFixedBy: { byEmail: 'a@test.local' } }), '');
});

test('2.46.0: stuckWith: a super admin may confirm only what two different admins handled (one re-opened it, the other set its amount)', () => {
  const O = 'owner@test.local', N = 'n@test.local', re = (e, t = T0) => ({ by: e, byEmail: e, at: at(t) }), am = (e, t = T0 + MIN) => ({ by: e, byEmail: e, at: at(t) });
  assert.strictEqual(r.stuckWith(O, pay('P-1', { reopened: re(O), amountFixedBy: am(N) })), N);
  assert.strictEqual(r.stuckWith('OWNER@test.local', pay('P-1', { reopened: re(N), amountFixedBy: am(O) })), N, 'the other way round, whatever the capitals');
  const no = (why, p, who = O) => assert.strictEqual(r.stuckWith(who, pay('P-1', p)), '', why);
  no('nobody handled it', {});
  no('one admin did both', { reopened: re(O), amountFixedBy: am(O) });
  no('only re-opened: the other admin can confirm', { reopened: re(O) });
  no('only the amount: the other admin can confirm', { amountFixedBy: am(O) });
  no('the amount was set before it was re-opened', { reopened: re(O, T0 + 2 * MIN), amountFixedBy: am(N) });
  no('recorded by this admin', { recordedBy: O, reopened: re(O), amountFixedBy: am(N) });
  no('Claude recorded it for this admin', { recordedBy: O, recordedVia: 'robot:claude', reopened: re(O), amountFixedBy: am(N) });
  no('Claude added the proof for this admin', { proofAddedVia: 'robot:claude', proofAddedByEmail: O, reopened: re(O), amountFixedBy: am(N) });
  no('an admin who handled nothing confirms the normal way', { reopened: re(O), amountFixedBy: am(N) }, 'c@test.local');
  no('no email', { reopened: re(O), amountFixedBy: am(N) }, '');
});

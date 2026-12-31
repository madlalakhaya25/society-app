// Copyright (c) 2026 Khaya Madlala. All rights reserved.
import test from 'node:test';
import assert from 'node:assert';
import * as r from '../../supabase/functions/api/lib/rules.js';

const society = { regFee: 65, levy: 65, popiaVersion: '2026-11' };
const active = { status: 'active', name: 'Thandi', surname: 'Mokoena', cell: '0821234567', regFee: { status: 'unpaid' } };

test('owed: registration fee and open calls; paid, credited and pending items left out', () => {
  const calls = [{ id: 'L-0001', open: true, person: 'J. Dlamini' }, { id: 'L-0002', open: true, person: 'S. Nkosi' }, { id: 'L-0003', open: false, person: 'Old' }];
  const m = { ...active, calls: { 'L-0001': 'paid' } };
  const owed = r.owedItems(society, m, calls, []);
  assert.deepStrictEqual(owed.map((o) => o.no), ['REG', 'L-0002']);
  assert.strictEqual(owed[1].label, 'Bereavement contribution for the late S. Nkosi');
  assert.strictEqual(owed[1].amount, 65);
  assert.deepStrictEqual(r.owedItems(society, m, calls, [{ items: ['REG', 'L-0002'] }]), []);
  assert.deepStrictEqual(r.owedItems(society, { ...m, regFee: { status: 'paid' } }, calls, []).map((o) => o.no), ['L-0002']);
});

test('waiting-list and former members owe nothing', () => {
  assert.deepStrictEqual(r.owedItems(society, { ...active, status: 'waiting' }, [{ id: 'L-1', open: true }], []), []);
});

test('support needs the registration fee', () => {
  assert.match(r.feeBlock(society, active), /R65 registration fee/);
  assert.strictEqual(r.feeBlock(society, { ...active, regFee: { status: 'paid' } }), '');
  assert.strictEqual(r.feeBlock({ ...society, regFeeLive: false }, active), '', 'not started yet: no block');
});

test('unpaid after the pay-by date means paused, and paying reactivates', () => {
  const late = { ...active, regFee: { status: 'unpaid', due: new Date(Date.now() - 1000) } };
  const early = { ...active, regFee: { status: 'unpaid', due: new Date(Date.now() + 86400000) } };
  assert.strictEqual(r.isPaused(society, late), true);
  assert.strictEqual(r.isPaused(society, early), false, 'still inside the pay-by date');
  assert.strictEqual(r.isPaused(society, { ...late, regFee: { status: 'paid' } }), false, 'paid: active again');
  assert.strictEqual(r.isPaused(society, { ...late, status: 'waiting' }), false);
  assert.strictEqual(r.isPaused({ ...society, regFeeLive: false }, late), false, 'fee not started');
  assert.match(r.feeBlock(society, late), /paused/);
});

test('privacy notice version must match', () => {
  assert.ok(!r.popiaOk(active, society));
  assert.ok(r.popiaOk({ ...active, popia: { version: '2026-11' } }, society));
  assert.ok(!r.popiaOk({ ...active, popia: { version: '2026-10' } }, society));
  const withRules = { ...society, rulesVersion: '2026-11-27' };
  assert.ok(!r.popiaOk({ ...active, popia: { version: '2026-11' } }, withRules), 'rules not yet accepted');
  assert.ok(r.popiaOk({ ...active, popia: { version: '2026-11' }, rules: { version: '2026-11-27' } }, withRules));
  assert.ok(!r.popiaOk({ ...active, popia: { version: '2026-11' }, rules: { version: '2026-01-01' } }, withRules), 'old rules version');
});

test('dates: no future dates, no very old dates', () => {
  assert.ok(r.validPastDate('2026-11-01', 2020));
  assert.ok(!r.validPastDate('2099-01-01', 2020));
  assert.ok(!r.validPastDate('2019-12-31', 2020));
  assert.ok(!r.validPastDate('01/11/2026', 2020));
});

test('request checks flag late listing, other cellphone and on-hold support', () => {
  const now = Date.parse('2026-11-12T10:00:00+02:00'); // reported a week after the death: a late report is a warning of its own
  const person = { role: 'Dependent', addedAt: '2026-11-10T10:00:00Z', name: 'X' };
  const c = r.requestChecks({ member: { ...active, onHold: { since: '2026-11-01T00:00:00Z', callId: 'L-0002' } }, person, dod: '2026-11-05', claimantCell: '0830000000', now });
  assert.strictEqual(c.length, 3);
  assert.deepStrictEqual(r.requestChecks({ member: active, person: { role: 'Main member' }, dod: '2026-11-05', claimantCell: '0830000000', now }), []);
  assert.match(r.requestChecks({ member: active, person: { role: 'Main member' }, dod: '2026-11-05', claimantCell: '0821234567', now }).join(), /late main member's own number/);
});

test('surname matching forgives one typing mistake only', () => {
  assert.ok(r.similarName('Mokoena', 'mokoena'));
  assert.ok(r.similarName('Mokoena', 'Mokoen'));
  assert.ok(r.similarName('Dlamini', 'Dlamni'));
  assert.ok(!r.similarName('Dlamini', 'Nkosi'));
  assert.ok(!r.similarName('Ndlovu', 'Ndlovuu x'));
});

test('fully active needs active status, paid fee and a family list', () => {
  assert.ok(r.fullyActive({ status: 'active', regFee: { status: 'paid' }, family: [{}] }));
  assert.ok(!r.fullyActive({ status: 'active', regFee: { status: 'paid' }, family: [] }));
  assert.ok(!r.fullyActive({ status: 'waiting', regFee: { status: 'paid' }, family: [{}] }));
});

test('SA ID numbers need a valid check digit', () => {
  assert.ok(r.saIdOk('8001015009087'));
  assert.ok(!r.saIdOk('8001015009088'));
  assert.ok(!r.saIdOk('123'));
});

test('hold rule (5 days): only active members who joined before the call and have not paid', () => {
  const now = Date.parse('2026-11-20T12:00:00Z');
  const call = { id: 'L-0001', openedAt: '2026-11-14T12:00:00Z', due: '2026-11-19T12:00:00Z' };
  const ms = [
    { bp: 'BP-0001', status: 'active', joinedAt: '2026-10-01', calls: {} },
    { bp: 'BP-0002', status: 'active', joinedAt: '2026-10-01', calls: { 'L-0001': 'paid' } },
    { bp: 'BP-0003', status: 'waiting', joinedAt: '2026-10-01', calls: {} },
    { bp: 'BP-0004', status: 'active', joinedAt: '2026-11-18', calls: {} },
    { bp: 'BP-0005', status: 'active', joinedAt: '2026-11-19T18:00:00Z', calls: {} },
  ];
  // BP-0004 joined while the call was open, before it was due: still owes it (decided 1 Dec).
  // BP-0005 joined after it was due: does not owe it (decided 2 Dec).
  assert.deepStrictEqual(r.holdsDue(ms, [call], now), { 'BP-0001': 'L-0001', 'BP-0004': 'L-0001' });
  assert.ok(r.owesAtClose(ms[3], call) && !r.owesAtClose(ms[4], call));
  assert.deepStrictEqual(r.owedItems(society, { ...ms[4], regFee: { status: 'paid' } }, [{ ...call, open: true }], []), []);
  assert.deepStrictEqual(r.owedItems(society, { ...ms[3], regFee: { status: 'paid' } }, [{ ...call, open: true }], []).map((o) => o.no), ['L-0001']);
  assert.deepStrictEqual(r.holdsDue(ms, [{ ...call, due: '2026-11-21T12:00:00Z' }], now), {});
});

test('hold rule (5 days): with the registration fee in use, only members who paid it owe the contribution (as in the admin counts)', () => {
  const now = Date.parse('2026-12-01T19:00:00Z');
  const call = { id: 'L-0001', openedAt: '2026-11-26T18:00:00Z', due: '2026-12-01T18:00:00Z' };
  const ms = [
    { bp: 'BP-0010', status: 'active', joinedAt: '2026-11-01', regFee: { status: 'paid' }, calls: {} },
    { bp: 'BP-0011', status: 'active', joinedAt: '2026-11-01', regFee: { status: 'unpaid', due: '2026-12-05' }, calls: {} },
    { bp: 'BP-0012', status: 'active', joinedAt: '2026-11-01', regFee: { status: 'unpaid', due: '2026-11-20' }, calls: {} }, // paused
    { bp: 'BP-0013', status: 'active', joinedAt: '2026-11-01', regFee: { status: 'paid' }, calls: { 'L-0001': 'credit' } },
  ];
  const fee = { regFee: 65 };
  assert.deepStrictEqual(r.holdsDue(ms, [call], now, fee), { 'BP-0010': 'L-0001' });
  assert.deepStrictEqual(r.holdsDue(ms, [call], now, { regFee: 65, regFeeLive: false }), { 'BP-0010': 'L-0001', 'BP-0011': 'L-0001', 'BP-0012': 'L-0001' }, 'fee switched off: everyone active owes');
  assert.deepStrictEqual(r.holdsDue(ms, [call], Date.parse('2026-12-01T17:00:00Z'), fee), {}, 'not before the due time');
});

test('5 days to pay (2.16.0): one setting; a contribution opened with 48 hours gets the 5 days, only ever later', () => {
  const H = 36e5, opened = Date.parse('2026-12-07T10:00:00Z');
  assert.strictEqual(r.PAY_DAYS, 5);
  assert.strictEqual(r.PAY_MS, 5 * 24 * H);
  const old = { id: 'L-0007', openedAt: new Date(opened), due: new Date(opened + 48 * H) };
  assert.strictEqual(r.callDue(old), opened + 120 * H, 'opened with 48 hours: due 5 days after it opened');
  assert.strictEqual(r.callDue({ ...old, due: new Date(opened + 200 * H) }), opened + 200 * H, 'a later due time is kept, never made earlier');
  assert.strictEqual(r.callDue({ id: 'L-0008', due: '2026-12-09T10:00:00Z' }), Date.parse('2026-12-09T10:00:00Z'), 'no opened date: the saved due time');
  assert.strictEqual(r.callDue({ id: 'L-0009', openedAt: new Date(opened) }), 0, 'no due time saved: nobody goes on hold for it, as before');
  // 3 days after it opened: under the old 48 hours BP-0001 would be on hold; now it is not due yet.
  const ms = [{ bp: 'BP-0001', status: 'active', joinedAt: '2026-10-01', calls: {} }];
  assert.deepStrictEqual(r.holdsDue(ms, [old], opened + 72 * H), {});
  assert.deepStrictEqual(r.holdsDue(ms, [old], opened + 121 * H), { 'BP-0001': 'L-0007' });
});

test('5 days to pay: who owes a contribution given more time is still decided by its first due time (firstDue)', () => {
  const H = 36e5, opened = Date.parse('2026-12-07T10:00:00Z');
  const moved = { id: 'L-0007', openedAt: new Date(opened), due: new Date(opened + 120 * H), firstDue: new Date(opened + 48 * H) };
  const joinedBetween = { bp: 'BP-0002', status: 'active', joinedAt: new Date(opened + 60 * H), calls: {} };
  const joinedBefore = { bp: 'BP-0003', status: 'active', joinedAt: new Date(opened + 10 * H), calls: {} };
  assert.strictEqual(r.joinBy(moved), opened + 48 * H);
  assert.ok(!r.joinedInTime(joinedBetween, moved), 'joined after the first due time: does not start owing it');
  assert.ok(r.joinedInTime(joinedBefore, moved));
  assert.deepStrictEqual(r.holdsDue([joinedBetween, joinedBefore], [moved], opened + 121 * H), { 'BP-0003': 'L-0007' });
  assert.ok(!r.owesAtClose(joinedBetween, moved));
  // A new contribution, due after 5 days: someone who joins on day 3 owes it (they joined before it was due).
  const fresh = { id: 'L-0010', openedAt: new Date(opened), due: new Date(opened + r.PAY_MS) };
  assert.ok(r.joinedInTime(joinedBetween, fresh));
});

test('5 days to pay: a hold only for an open contribution that is not due yet ends; a hold for anything else stays', () => {
  const H = 36e5, now = Date.parse('2026-12-09T12:00:00Z');
  // L-0001 opened 7 days ago (past due even with 5 days); L-0002 opened 3 days ago with 48 hours (due in 2 days now).
  const older = { id: 'L-0001', open: true, openedAt: new Date(now - 7 * 24 * H), due: new Date(now - 5 * 24 * H) };
  const newer = { id: 'L-0002', open: true, openedAt: new Date(now - 72 * H), due: new Date(now - 24 * H) };
  const calls = [older, newer];
  const m = (bp, extra) => ({ bp, status: 'active', joinedAt: '2026-10-01', calls: { 'L-0001': 'paid' }, ...extra });
  const onlyNewer = m('BP-0001', { onHold: { since: new Date(now - 20 * H), callId: 'L-0002' } });
  assert.ok(r.holdEndsEarly(onlyNewer, calls, now), 'held only for L-0002, which is not due until 5 days after it opened');
  const owesOlder = m('BP-0002', { calls: {}, onHold: { since: new Date(now - 4 * 24 * H), callId: 'L-0001' } });
  assert.ok(!r.holdEndsEarly(owesOlder, calls, now), 'held for the older unpaid L-0001: stays on hold');
  const heldNewerOwesOlder = m('BP-0003', { calls: {}, onHold: { since: new Date(now - 20 * H), callId: 'L-0002' } });
  assert.ok(!r.holdEndsEarly(heldNewerOwesOlder, calls, now), 'also owes L-0001, past its due time: stays on hold');
  const keptOwing = m('BP-0004', { arrears: { 'L-0000': { amount: 75 } }, onHold: { since: new Date(now - 20 * H), callId: 'L-0002' } });
  assert.ok(!r.holdEndsEarly(keptOwing, calls, now), 'still owes a closed contribution kept owing: stays on hold');
  assert.ok(r.holdEndsEarly({ ...keptOwing, calls: { ...keptOwing.calls, 'L-0000': 'paid' } }, calls, now), 'the kept-owing one is paid: nothing else keeps the hold');
  const closedCall = m('BP-0005', { onHold: { since: new Date(now - 20 * H), callId: 'L-0099' } });
  assert.ok(!r.holdEndsEarly(closedCall, calls, now), 'held for a contribution that is not open (for example after coming back): stays');
  assert.ok(!r.holdEndsEarly(onlyNewer, calls, now + 3 * 24 * H), 'once L-0002 is past its 5 days, the hold is right');
  assert.ok(!r.holdEndsEarly(m('BP-0006'), calls, now), 'not on hold: nothing to end');
});

test('the member pages say the same number of days to pay as the rule (rules.PAY_DAYS)', async () => {
  const { readFileSync } = await import('node:fs');
  const html = readFileSync(new URL('../../web/member/index.html', import.meta.url), 'utf8');
  const said = [...html.matchAll(/contribution within (\d+) days|pays R75 within (\d+) days/g)].map((x) => Number(x[1] || x[2]));
  assert.ok(said.length >= 2, 'the join and rules pages say how many days members have');
  assert.deepStrictEqual([...new Set(said)], [r.PAY_DAYS]);
  assert.doesNotMatch(html, /48 hours|within 2 days/);
});

test('death report review: a member on the waiting list is flagged for the admin', () => {
  const base = { person: { role: 'Main member' }, dod: '2026-11-28', claimantCell: '0821234567', society: {}, now: Date.parse('2026-11-30T10:00:00Z') };
  assert.ok(r.requestReview({ ...base, member: { status: 'waiting', cell: '0821234567' } }).warn.includes('Member is on the waiting list, not the main list'));
  assert.ok(!r.requestReview({ ...base, member: { status: 'active', cell: '0821234567' } }).warn.some((w) => /waiting list|status/.test(w)));
});

test('thank-you link goes to the member in international format', () => {
  const t = r.thanksLink('Demo', { name: 'Thandi M', cell: '0821234567' }, { no: 'P-0001', amount: 65, items: ['REG'] });
  assert.ok(t.wa.startsWith('https://wa.me/27821234567?text='));
  assert.match(decodeURIComponent(t.wa), /registration fee is now paid/);
  assert.strictEqual(r.thanksLink('Demo', { name: 'X', cell: '' }, { items: [] }), null);
});

test('death report review: cover start, fee confirmed after the death, late report; certificate names; death reasons', () => {
  const society = { regFee: 65, coverFrom: '2026-11-23' };
  const member = { cell: '0821234567', regFee: { status: 'paid' } };
  const person = { role: 'dependent', addedAt: new Date('2026-11-06T18:00:00Z') };
  const now = Date.parse('2026-11-28T12:00:00+02:00');
  const good = r.requestReview({ member, person, dod: '2026-11-24', claimantCell: '0821234567', society, feePaidAt: Date.parse('2026-11-20T12:00:00Z'), now });
  assert.deepStrictEqual(good.warn, []);
  assert.strictEqual(good.ok.length, 4);
  const early = r.requestReview({ member, person, dod: '2026-11-22', claimantCell: '0821234567', society, feePaidAt: Date.parse('2026-11-25T12:00:00Z'), now });
  assert.ok(early.warn.some((w) => /before the group went live/.test(w)));
  assert.ok(early.warn.some((w) => /confirmed after the date of death/.test(w)));
  const late = r.requestReview({ member, person, dod: '2026-07-01', claimantCell: '0821234567', society: { coverFrom: '2026-01-01' }, now });
  assert.ok(late.warn.some((w) => /more than 90/.test(w)));
  assert.ok(r.requestReview({ member: { ...member, regFee: { status: 'unpaid' } }, person, dod: '2026-11-24', claimantCell: '0821234567', society, now }).warn.includes('Joining fee not paid'));
  // 2.7.0 hard stops (never approved): fee not paid, before the group went live, before the person was listed, on hold that day.
  assert.deepStrictEqual(good.stop, []);
  assert.deepStrictEqual(late.stop, ['Date of death is on or before the day this person was listed (2026-11-06)'], 'the late report itself is a ✗ for two admins, not a stop');
  assert.ok(early.stop.some((w) => /before the group went live/.test(w)) && !early.stop.some((w) => /confirmed after/.test(w)));
  assert.deepStrictEqual(r.requestReview({ member: { ...member, regFee: { status: 'unpaid' } }, person, dod: '2026-11-24', claimantCell: '0821234567', society, now }).stop, ['Joining fee not paid']);
  assert.match(r.requestReview({ member, person: { ...person, addedAt: new Date('2026-11-25T12:00:00Z') }, dod: '2026-11-24', claimantCell: '0821234567', society, now }).stop.join(), /on or before the day this person was listed/);
  assert.match(r.requestReview({ member: { ...member, onHold: { since: new Date('2026-11-23T12:00:00Z'), callId: 'L-0002' } }, person, dod: '2026-11-24', claimantCell: '0821234567', society, now }).stop.join(), /ON HOLD.*L-0002/);
  assert.ok(r.certNameFits('Sihle Ngcobo', 'SIHLE VUSI NGCOBO'));
  assert.ok(r.certNameFits('Ntombifuthi Ngcamu', 'Ntombifuthi Nomusa Ngcamu'));
  assert.ok(r.certNameFits('Ntombifuti Ngcamu', 'Ntombifuthi Nomusa Ngcamu'), 'one typing mistake is fine');
  assert.ok(!r.certNameFits('Sihle Ngcobo', 'Sihle Vusi Mkhize'));
  for (const why of ['deceased', 'She died on Monday', 'passed away', 'Ushonile', 'RIP']) assert.ok(r.deathReason(why), why);
  for (const why of ['Moved to another group', 'Duplicate entry', 'Asked to be taken off']) assert.ok(!r.deathReason(why), why);
});

test('shared rules: fee in use, fee paid, and the two-admin rule', () => {
  assert.strictEqual(r.feeInUse({ regFee: 65 }), true);
  assert.strictEqual(r.feeInUse({ regFee: 65, regFeeLive: false }), false);
  assert.strictEqual(r.feeInUse({ regFee: 0 }), false);
  assert.strictEqual(r.feeInUse({}), false);
  assert.strictEqual(r.regPaid({ regFee: { status: 'paid' } }), true);
  assert.strictEqual(r.regPaid({ regFee: { status: 'unpaid' } }), false);
  assert.strictEqual(r.regPaid({}), false);
  assert.strictEqual(r.sameAdmin('a@x.org', 'a@x.org'), true);
  assert.strictEqual(r.sameAdmin('a@x.org', 'b@x.org'), false);
  assert.strictEqual(r.sameAdmin('a@x.org', undefined), false);
});

test('looks the society can choose (Sunrise went in 2.14.0)', () => {
  assert.deepStrictEqual(r.LOOKS, ['shweshwe', 'shweshwe-gold', 'indigo', 'night', 'evening', 'ember', 'clear']); // 2.63.0: three added; 2.91.6: Evening
  assert.ok(!r.LOOKS.includes('sunrise'));
});

test('odd amounts: more than due becomes credit; R5 or less over is a round-up; short is short (2.30.0)', () => {
  const base = { regFee: 150, levy: 75, callAmounts: { 'L-0001': 75, 'L-0002': 75 } };
  let a = r.allocate({ ...base, amount: 100, items: ['L-0001'] });
  assert.deepStrictEqual(a.paid, ['L-0001']); assert.strictEqual(a.credit, 25); assert.strictEqual(a.roundup, 0);
  assert.deepStrictEqual(a.parts, { reg: 0, contrib: 75, ahead: 25, extra: 0 });
  a = r.allocate({ ...base, amount: 165, items: ['L-0001'] });
  assert.strictEqual(a.credit, 90);
  a = r.allocate({ ...base, amount: 80, items: ['L-0001'] });
  assert.deepStrictEqual(a.paid, ['L-0001']); assert.strictEqual(a.credit, 0); assert.strictEqual(a.roundup, 5);
  assert.deepStrictEqual(a.parts, { reg: 0, contrib: 75, ahead: 0, extra: 5 });
  // 2.30.0: R70 no longer pays a R75 contribution: it is a part payment and R5 is still owed.
  a = r.allocate({ ...base, amount: 70, items: ['L-0001'] });
  assert.deepStrictEqual([a.paid, a.part, a.short], [[], { 'L-0001': 70 }, { 'L-0001': 5 }]); assert.deepStrictEqual(a.parts, { reg: 0, contrib: 70, ahead: 0, extra: 0 });
  a = r.allocate({ ...base, amount: 74.99, items: ['L-0001'] });
  assert.deepStrictEqual([a.paid, a.part, a.short], [[], { 'L-0001': 74.99 }, { 'L-0001': 0.01 }], 'one cent short is short');
  a = r.allocate({ ...base, amount: 5, items: ['L-0001'], part: { 'L-0001': 70 } });
  assert.deepStrictEqual([a.paid, a.part], [['L-0001'], {}], 'the R5 still owed finishes it');
  a = r.allocate({ ...base, amount: 225, items: ['REG', 'L-0001'] });
  assert.deepStrictEqual(a.paid, ['REG', 'L-0001']); assert.strictEqual(a.credit, 0);
});

test('odd amounts: short payments stay unpaid until topped up', () => {
  const base = { regFee: 150, levy: 75, callAmounts: { 'L-0001': 75, 'L-0002': 75 } };
  let a = r.allocate({ ...base, amount: 30, items: ['L-0001'] });
  assert.deepStrictEqual(a.paid, []); assert.deepStrictEqual(a.part, { 'L-0001': 30 }); assert.deepStrictEqual(a.short, { 'L-0001': 45 });
  assert.deepStrictEqual(a.parts, { reg: 0, contrib: 30, ahead: 0, extra: 0 });
  a = r.allocate({ ...base, amount: 45, items: ['L-0001'], part: { 'L-0001': 30 } });
  assert.deepStrictEqual(a.paid, ['L-0001']); assert.deepStrictEqual(a.part, {});
  a = r.allocate({ ...base, amount: 100, items: ['REG', 'L-0001'] });
  assert.deepStrictEqual(a.paid, []); assert.deepStrictEqual(a.part, { REG: 100 }); assert.deepStrictEqual(a.short, { REG: 50, 'L-0001': 75 });
  a = r.allocate({ ...base, amount: 120, items: ['L-0001', 'L-0002'] });
  assert.deepStrictEqual(a.paid, ['L-0001']); assert.deepStrictEqual(a.part, { 'L-0002': 45 });
  // Already paid (for example from credit meanwhile): the money goes on to the rest, then credit.
  a = r.allocate({ ...base, amount: 75, items: ['L-0001'], paid: ['L-0001'] });
  assert.deepStrictEqual(a.paid, []); assert.strictEqual(a.credit, 75);
  const parts = (x) => x.parts.reg + x.parts.contrib + x.parts.ahead + x.parts.extra;
  for (const amount of [1, 30, 70, 75, 80, 81, 100, 149, 225, 300]) assert.strictEqual(parts(r.allocate({ ...base, amount, items: ['REG', 'L-0001'] })), amount);
});

test('odd amounts: paid in advance', () => {
  const base = { regFee: 150, levy: 75 };
  assert.strictEqual(r.allocate({ ...base, amount: 150, items: ['ADV2'] }).credit, 150);
  // 2.30.0: never more credit than the money (before, R145 for two ahead became R150 and R70 for one became R75).
  let a = r.allocate({ ...base, amount: 145, items: ['ADV2'] });
  assert.strictEqual(a.credit, 145); assert.deepStrictEqual(a.parts, { reg: 0, contrib: 0, ahead: 145, extra: 0 });
  a = r.allocate({ ...base, amount: 70, items: ['ADV1'] });
  assert.deepStrictEqual([a.credit, a.roundup, a.parts.ahead], [70, 0, 70], 'R70 ahead is R70 credit');
  for (let amount = 1; amount <= 500; amount += 0.25) {
    const x = r.allocate({ ...base, amount, items: ['ADV2'] });
    assert.ok(x.credit <= amount + 1e-9, `R${amount}: no credit that was not paid`);
  }
  a = r.allocate({ ...base, amount: 154, items: ['ADV2'] });
  assert.strictEqual(a.credit, 150); assert.strictEqual(a.roundup, 4);
  assert.strictEqual(r.allocate({ ...base, amount: 100, items: ['ADV2'] }).credit, 100);
  assert.strictEqual(r.allocate({ ...base, amount: 200, items: ['ADV2'] }).credit, 200);
});

test('owed (2.30.0): money paid ahead that is less than a contribution counts towards it; the member sees what is still to pay', () => {
  const calls = [{ id: 'L-0002', open: true, person: 'S. Nkosi', amount: 75, openedAt: '2026-12-01' }, { id: 'L-0003', open: true, person: 'T. Dube', amount: 75, openedAt: '2026-12-05' }];
  const m = { ...active, regFee: { status: 'paid' }, credit: 70 };
  const o = r.owedItems(society, m, calls, []);
  assert.deepStrictEqual(o.map((x) => [x.no, x.amount, x.credit]), [['L-0002', 5, 70], ['L-0003', 75, undefined]], 'oldest first, once');
  const plan = r.planFor(5, ['L-0002'], o, { levy: 75 });
  assert.deepStrictEqual([plan.paid, plan.short, plan.credit], [['L-0002'], {}, 0], 'R5 plus the R70 pays it');
  // At confirm the payment is a part, and the credit pays the rest (payFromCredit): R75 really covered, nothing made up.
  const a = r.allocate({ amount: 5, items: ['L-0002'], levy: 75, callAmounts: { 'L-0002': 75 } });
  const after = { ...m, part: a.part };
  assert.strictEqual(r.payFromCredit(after, calls[0], 75, new Date('2026-12-06')), 70);
  assert.deepStrictEqual([after.calls['L-0002'], after.credit, after.part, after.partBeforeCredit], ['credit', 0, undefined, { 'L-0002': 5 }]);
  // Credit that covers a whole contribution is left to pay it by itself; the registration fee not paid: credit is not counted.
  assert.strictEqual(r.owedItems(society, { ...m, credit: 80 }, calls, [])[0].amount, 75);
  assert.strictEqual(r.owedItems({ ...society, regFee: 65 }, { ...m, regFee: { status: 'unpaid' } }, calls, []).find((x) => x.no === 'L-0002').amount, 75);
  // Credit of R70 alone never pays a R75 contribution.
  const alone = { ...m, calls: {} };
  assert.strictEqual(r.payFromCredit(alone, calls[0], 75), 0);
  assert.strictEqual(alone.credit, 70);
});

test('owed: a part payment lowers what is still due', () => {
  const calls = [{ id: 'L-0002', open: true, person: 'S. Nkosi', amount: 75 }];
  const o = r.owedItems(society, { ...active, regFee: { status: 'paid' }, part: { 'L-0002': 30 } }, calls, []);
  assert.deepStrictEqual([o[0].amount, o[0].full, o[0].part], [45, 75, 30]);
});

test('record amount first: oldest contribution first, default items and the credit limit', () => {
  const calls = [{ id: 'L-0002', open: true, person: 'B', openedAt: new Date('2026-11-10') }, { id: 'L-0001', open: true, person: 'A', openedAt: new Date('2026-11-01') }];
  const s = { regFee: 65, levy: 75 };
  const owed = r.owedItems(s, { ...active, calls: {} }, calls, []);
  assert.deepStrictEqual(owed.map((o) => o.no), ['REG', 'L-0001', 'L-0002']);
  assert.deepStrictEqual(r.defaultItems(owed, 10, 75), ['REG', 'L-0001', 'L-0002']);
  assert.deepStrictEqual(r.defaultItems([], 150, 75), ['ADV2']);
  assert.deepStrictEqual(r.defaultItems([], 20, 75), ['ADV1']);
  assert.deepStrictEqual(r.defaultItems([], 2000, 75), ['ADV6']);
  assert.deepStrictEqual(r.defaultItems([], 75, 0), []);
  const p = r.planFor(140, ['REG', 'L-0001', 'L-0002'], owed, s);
  assert.deepStrictEqual(p.paid, ['REG', 'L-0001']); assert.deepStrictEqual(p.took, { REG: 65, 'L-0001': 75, 'L-0002': 0 }); assert.deepStrictEqual(p.short, { 'L-0002': 75 });
  assert.strictEqual(r.creditRoom(s, { credit: 0 }, []), 450);
  assert.strictEqual(r.creditRoom(s, { credit: 300 }, [{ items: ['ADV1'] }, { items: ['L-0001'], plan: { credit: 25 } }]), 50);
  assert.strictEqual(r.creditRoom(s, { credit: 500 }, []), 0);
  assert.strictEqual(r.creditRoom({ levy: 0 }, { credit: 0 }, []), 0);
});

test('money already paid over the credit limit is kept as credit, with a note for the checking admin', () => {
  // A member with R450 credit later sends R500 more when R450 fits: R50 is over the limit, not refused.
  assert.strictEqual(r.overLimitNote(500, 450, 75), 'R50 more than the usual limit of 6 contributions ahead (R450): kept as credit anyway');
  assert.strictEqual(r.overLimitNote(75, 0, 75), 'R75 more than the usual limit of 6 contributions ahead (R450): kept as credit anyway');
  assert.strictEqual(r.overLimitNote(450, 450, 75), '');
  assert.strictEqual(r.overLimitNote(455, 450, 75), '', 'R5 or less either way is not worth a note');
  assert.strictEqual(r.overLimitNote(0, 0, 75), '');
});

test('a contribution kept owing after it was closed is still owed, first, until it is paid', () => {
  const s = { regFee: 65, levy: 75 };
  const open = [{ id: 'L-0002', open: true, person: 'B', openedAt: new Date('2026-12-02') }];
  const m = { ...active, regFee: { status: 'paid' }, calls: {}, arrears: { 'L-0001': { amount: 75, person: 'A', openedAt: new Date('2026-11-28') } } };
  assert.deepStrictEqual(r.owedItems(s, m, open, []).map((o) => [o.no, o.amount, !!o.closed]), [['L-0001', 75, true], ['L-0002', 75, false]]);
  assert.deepStrictEqual(r.owedItems(s, { ...m, calls: { 'L-0001': 'paid' } }, open, []).map((o) => o.no), ['L-0002'], 'paid: no longer owed');
  assert.deepStrictEqual(r.owedItems(s, m, open, [{ items: ['L-0001'] }]).map((o) => o.no), ['L-0002'], 'a payment for it is waiting');
  assert.deepStrictEqual(r.owedItems(s, { ...m, status: 'left' }, open, []), [], 'a member who left owes nothing here');
  assert.strictEqual(r.owesAtClose({ status: 'active', regFee: { status: 'paid' }, calls: {} }, { id: 'L-0001' }, { regFee: 65 }), true);
  assert.strictEqual(r.owesAtClose({ status: 'active', regFee: { status: 'unpaid' }, calls: {} }, { id: 'L-0001' }, { regFee: 65 }), false, 'registration not paid: does not owe it');
  assert.strictEqual(r.owesAtClose({ status: 'active', regFee: { status: 'paid' }, calls: { 'L-0001': 'credit' } }, { id: 'L-0001' }, { regFee: 65 }), false);
});

test('possible doubles: same member and amount, within 2 days or the same paid-on date', () => {
  const at = (iso) => ({ $date: iso });
  const p = { no: 'P-0600', bp: 'BP-0103', amount: 75, paidOn: '2026-12-03', receivedAt: at('2026-12-03T12:00:00Z') };
  const o = (no, extra) => ({ no, bp: 'BP-0103', amount: 75, paidOn: '2026-12-01', status: 'to-check', ...extra });
  assert.deepStrictEqual(r.possibleDoubles(p, [o('P-0527', { receivedAt: at('2026-12-03T08:00:00Z') })]).map((x) => x.no), ['P-0527'], '4 hours apart');
  assert.strictEqual(r.possibleDoubles(p, [o('P-0527', { receivedAt: at('2026-12-01T13:00:00Z') })]).length, 1, '47 hours apart');
  assert.strictEqual(r.possibleDoubles(p, [o('P-0527', { receivedAt: at('2026-12-01T11:00:00Z') })]).length, 0, '49 hours apart, another paid-on date');
  assert.strictEqual(r.possibleDoubles(p, [o('P-0527', { receivedAt: at('2026-11-20T11:00:00Z'), paidOn: '2026-12-03' })]).length, 1, 'same paid-on date');
  assert.strictEqual(r.possibleDoubles(p, [o('P-0527', { receivedAt: Date.parse('2026-12-03T10:00:00Z') })]).length, 1, 'milliseconds work too');
  assert.strictEqual(r.possibleDoubles(p, [o('P-0527', { receivedAt: at('2026-12-03T08:00:00Z'), amount: 150 })]).length, 0, 'another amount');
  assert.strictEqual(r.possibleDoubles(p, [o('P-0527', { receivedAt: at('2026-12-03T08:00:00Z'), bp: 'BP-0104' })]).length, 0, 'another member');
  assert.strictEqual(r.possibleDoubles(p, [o('P-0527', { receivedAt: at('2026-12-03T08:00:00Z'), status: 'rejected' })]).length, 0, 'rejected');
  assert.strictEqual(r.possibleDoubles(p, [o('P-0600', { receivedAt: at('2026-12-03T08:00:00Z') })]).length, 0, 'not itself');
  assert.deepStrictEqual(r.possibleDoubles(p, [o('P-0501', { receivedAt: at('2026-12-02T08:00:00Z') }), o('P-0527', { receivedAt: at('2026-12-03T09:00:00Z') })]).map((x) => x.no), ['P-0527', 'P-0501'], 'closest first');
  // A payment being filed now has no receivedAt yet: now is used.
  assert.strictEqual(r.possibleDoubles({ bp: 'BP-0103', amount: 75, paidOn: '2020-01-01' }, [o('P-0527', { receivedAt: Date.now() - 36e5 })]).length, 1);
  assert.strictEqual(r.doubleNote([r.doubleOf(o('P-0527', {}))]), 'Possible double of P-0527 (R75, from the member, waiting for a check)');
  assert.strictEqual(r.doubleNote([r.doubleOf(o('P-0527', { recordedByName: 'Zoliswa', status: 'confirmed', file: 'x.jpg' }))]), 'Possible double of P-0527 (R75, recorded by Zoliswa, confirmed)');
  assert.strictEqual(r.doubleOf(o('P-0527', { file: 'a/b.jpg', receivedAt: at('2026-12-03T08:00:00Z') })).file, 'a/b.jpg');
  assert.strictEqual(r.doubleNote([]), '');
});

test('undo a payment recorded twice: credit taken off; credit already used gives the contribution back as owed', () => {
  const calls = [{ id: 'L-0001', open: false, amount: 75, openedAt: '2026-11-25' }, { id: 'L-0002', open: true, amount: 75, openedAt: '2026-12-03' }];
  const adv = { no: 'P-0900', status: 'confirmed', amount: 75, items: ['ADV1'] }; // older payment: nothing kept about where the money went
  // The extra credit already paid L-0002: L-0002 is owed again, credit stays 0.
  let u = r.undoPlan({ bp: 'BP-0900', credit: 0, calls: { 'L-0001': 'paid', 'L-0002': 'credit' } }, adv, calls, 75);
  assert.deepStrictEqual([u.credit, u.unpay, u.back, u.took, u.calls], [0, ['L-0002'], ['L-0002'], 75, { 'L-0001': 'paid' }]);
  // Credit still there: only taken off.
  u = r.undoPlan({ bp: 'BP-0900', credit: 150, calls: { 'L-0001': 'paid', 'L-0002': 'credit' } }, { ...adv, applied: { paid: [], credit: 75, short: {} } }, calls, 75);
  assert.deepStrictEqual([u.credit, u.unpay], [75, []]);
  // A payment that paid an open contribution: owed again.
  u = r.undoPlan({ credit: 0, calls: { 'L-0002': 'paid' } }, { no: 'P-0901', status: 'confirmed', amount: 75, items: ['L-0002'], applied: { paid: ['L-0002'], credit: 0, short: {} } }, calls, 75);
  assert.deepStrictEqual([u.credit, u.unpay, u.back], [0, ['L-0002'], []]);
  // By hand: a closed contribution, the joining fee, a part payment, not confirmed, credit used for a closed contribution, old mixed payment.
  assert.match(r.undoPlan({ credit: 0, calls: { 'L-0001': 'paid' } }, { no: 'P-1', status: 'confirmed', amount: 75, applied: { paid: ['L-0001'], credit: 0 } }, calls, 75).error, /L-0001, which is closed/);
  assert.match(r.undoPlan({ credit: 0 }, { no: 'P-2', status: 'confirmed', amount: 65, applied: { paid: ['REG'], credit: 0 } }, calls, 75).error, /joining fee/);
  assert.match(r.undoPlan({ credit: 0 }, { no: 'P-3', status: 'confirmed', amount: 40, applied: { paid: [], credit: 0, short: { 'L-0002': 35 } } }, calls, 75).error, /paid part of L-0002/);
  assert.match(r.undoPlan({ credit: 0 }, { ...adv, status: 'to-check' }, calls, 75).error, /Only a confirmed/);
  assert.match(r.undoPlan({ bp: 'BP-0900', credit: 0, calls: { 'L-0001': 'credit' } }, adv, calls, 75).error, /BP-0900 does not have R75 credit left/);
  assert.match(r.undoPlan({ credit: 0 }, { no: 'P-4', status: 'confirmed', amount: 75, items: ['L-0002'] }, calls, 75).error, /before the app kept/);
  // Old payment with its other payments known (2.6.2): worked out when certain.
  const old = { no: 'P-0902', bp: 'BP-0902', status: 'confirmed', amount: 75, items: ['L-0002'] };
  u = r.undoPlan({ bp: 'BP-0902', credit: 0, calls: { 'L-0002': 'paid' } }, old, calls, 75, [old]);
  assert.deepStrictEqual([u.credit, u.unpay, u.took], [0, ['L-0002'], 0]);
  // More than R5 over became credit; R5 or less was a round-up.
  u = r.undoPlan({ bp: 'BP-0902', credit: 165, calls: { 'L-0002': 'paid' } }, { ...old, amount: 240 }, calls, 75, [old]);
  assert.deepStrictEqual([u.credit, u.unpay, u.took], [0, ['L-0002'], 165]);
  assert.strictEqual(r.undoPlan({ bp: 'BP-0902', credit: 0, calls: { 'L-0002': 'paid' } }, { ...old, amount: 80 }, calls, 75, [old]).took, 0);
  // Not certain: still by hand.
  const unsure = (m, p, others) => assert.match(r.undoPlan(m, p, calls, 75, others).error, /cannot be worked out for certain/);
  unsure({ calls: { 'L-0002': 'paid' } }, old, [old, { no: 'P-0903', bp: 'BP-0902', status: 'confirmed', amount: 75, items: ['L-0002'] }]); // two payments for L-0002
  unsure({ calls: { 'L-0002': 'credit' } }, old, [old]); // L-0002 was paid from credit, not by this payment
  unsure({ calls: { 'L-0002': 'paid' } }, { ...old, amount: 40 }, [old]); // a part payment
  unsure({ calls: { 'L-0002': 'paid' } }, { ...old, items: ['REG', 'L-0002'], amount: 140 }, [old]); // the joining fee
  // The other payment of a double that was rejected or undone does not count.
  u = r.undoPlan({ bp: 'BP-0902', credit: 0, calls: { 'L-0002': 'paid' } }, old, calls, 75, [old, { no: 'P-0904', bp: 'BP-0902', status: 'undone', amount: 75, items: ['L-0002'] }]);
  assert.deepStrictEqual(u.unpay, ['L-0002']);
  // An undone payment is no longer a possible double.
  assert.strictEqual(r.possibleDoubles({ bp: 'BP-1', amount: 75, paidOn: '2026-12-01' }, [{ no: 'P-5', bp: 'BP-1', amount: 75, paidOn: '2026-12-01', status: 'undone' }]).length, 0);
});

test('2.48.0: super-admin undo of a closed contribution: it is owed again and no credit is made (the money left the record)', () => {
  const calls = [
    { id: 'L-0001', open: true, amount: 75, openedAt: '2026-12-01' },
    { id: 'L-0002', open: false, amount: 75, openedAt: '2026-11-20', closedAt: '2026-12-10' },
  ];
  const p = {
    no: 'P-0765',
    bp: 'BP-0172',
    status: 'confirmed',
    amount: 75,
    items: ['L-0002'],
    applied: { paid: ['L-0002'], credit: 0, short: {}, took: { 'L-0002': 75 }, parts: { reg: 0, contrib: 75, ahead: 0, extra: 0 } },
  };
  const u = r.undoClosedPlan({ bp: 'BP-0172', credit: 20, calls: { 'L-0002': 'paid' } }, p, calls, 75);
  assert.deepStrictEqual([u.error, u.credit, u.closed, u.unpay], [undefined, 20, ['L-0002'], ['L-0002']]);

  const open = r.undoClosedPlan(
    { bp: 'BP-0172', credit: 0, calls: { 'L-0001': 'paid', 'L-0002': 'paid' } },
    { ...p, amount: 150, applied: { paid: ['L-0001', 'L-0002'], credit: 0, short: {}, took: { 'L-0001': 75, 'L-0002': 75 }, parts: { reg: 0, contrib: 150, ahead: 0, extra: 0 } } },
    calls,
    75,
  );
  assert.deepStrictEqual([open.credit, open.closed, open.unpay], [0, ['L-0002'], ['L-0001', 'L-0002']]);
});

test('closed-payment undo can use verified earlier parts when the old payment history is uncertain', () => {
  const calls = [
    { id: 'L-0003', open: false, amount: 75 },
    { id: 'L-0004', open: false, amount: 75 },
  ];
  const p = {
    no: 'P-0765', bp: 'BP-0172', status: 'confirmed', amount: 75,
    applied: { paid: ['L-0003', 'L-0004'], credit: 0, short: {}, took: { 'L-0003': 50, 'L-0004': 25 }, parts: { reg: 0, contrib: 75, ahead: 0, extra: 0 } },
  };
  const member = { bp: 'BP-0172', credit: 10, calls: { 'L-0003': 'paid', 'L-0004': 'paid' } };
  const uncertain = r.undoClosedPlan(member, p, calls, 75, [p]);
  assert.match(uncertain.error, /cannot be worked out for certain/);
  assert.deepStrictEqual(uncertain.needsParts, [{ id: 'L-0003', full: 75 }, { id: 'L-0004', full: 75 }]);

  const verified = { 'L-0003': 25, 'L-0004': 50 };
  const u = r.undoClosedPlan(member, p, calls, 75, [p], verified);
  assert.deepStrictEqual([u.error, u.credit, u.before, u.part], [undefined, 10, verified, verified]);
  assert.match(r.undoClosedPlan(member, p, calls, 75, [p], { 'L-0003': 75, 'L-0004': 0 }).error, /up to \(but not including\)/);
  assert.match(r.undoClosedPlan(member, p, calls, 75, [p], { 'L-0003': 25, 'L-0004': 20 }).error, /do not reconcile/);
});

test('undo (2.22.2): a contribution the payment put nothing towards is left as it is; a real part payment is still by hand', () => {
  const calls = [{ id: 'L-0003', open: true, amount: 75, openedAt: '2026-12-05' }, { id: 'L-0004', open: true, amount: 75, openedAt: '2026-12-08' }];
  // Made up: R70 filed for L-0003 and L-0004, confirmed before 2.30.0: L-0003 counted as paid (R5 either way, as then); the money
  // ran out, so L-0004 got nothing. (Since 2.30.0 R70 is a part payment of L-0003: see 'odd amounts'.)
  const applied = { paid: ['L-0003'], credit: 0, roundup: 0, short: { 'L-0004': 75 }, parts: { reg: 0, contrib: 70, ahead: 0, extra: 0 } }; // as adminDecidePayment kept it (no took)
  const p = { no: 'P-0910', status: 'confirmed', amount: 70, items: ['L-0003', 'L-0004'], applied };
  const hold = { callId: 'L-0004', since: '2026-12-13' };
  let u = r.undoPlan({ bp: 'BP-0910', credit: 0, calls: { 'L-0003': 'paid' }, onHold: hold }, p, calls, 75);
  assert.deepStrictEqual([u.error, u.credit, u.calls, u.unpay, u.back, u.took], [undefined, 0, {}, ['L-0003'], [], 0], 'L-0003 owed again; L-0004 not touched');
  assert.deepStrictEqual(r.partPaid(applied, Object.fromEntries(calls.map((c) => [c.id, c])), 75), []);
  // L-0004 was paid later by another payment: it stays paid. Credit she has is not touched either.
  u = r.undoPlan({ bp: 'BP-0910', credit: 30, calls: { 'L-0003': 'paid', 'L-0004': 'paid' } }, p, calls, 75);
  assert.deepStrictEqual([u.credit, u.calls, u.unpay], [30, { 'L-0004': 'paid' }, ['L-0003']]);
  // A contribution amount left to the levy works the same.
  u = r.undoPlan({ credit: 0, calls: { 'L-0003': 'paid' } }, p, calls.map((c) => ({ ...c, amount: 0 })), 75);
  assert.deepStrictEqual(u.unpay, ['L-0003']);
  // Still by hand: some of this payment went to L-0004 (R100: R75 to L-0003, R25 kept towards L-0004).
  const b = r.allocate({ amount: 100, items: ['L-0003', 'L-0004'], levy: 75, callAmounts: { 'L-0003': 75, 'L-0004': 75 } });
  assert.deepStrictEqual([b.short, b.part], [{ 'L-0004': 50 }, { 'L-0004': 25 }]);
  const real = { ...p, no: 'P-0911', amount: 100, applied: { paid: b.paid, credit: b.credit, roundup: b.roundup, short: b.short, parts: b.parts } };
  assert.match(r.undoPlan({ credit: 0, calls: { 'L-0003': 'paid' }, part: { 'L-0004': 25 } }, real, calls, 75).error, /^P-0911 paid part of L-0004\. Undo it by hand\.$/);
  // Still by hand: L-0004 already had R30 from an earlier payment (short by less than its full amount), the joining fee short,
  // and a contribution that is not found or has no amount: never assumed to have had nothing.
  const short = (sh, cs = calls, lv = 75) => r.undoPlan({ credit: 0, calls: { 'L-0003': 'paid' } }, { ...p, applied: { ...applied, short: sh } }, cs, lv).error;
  assert.match(short({ 'L-0004': 45 }), /paid part of L-0004/);
  assert.match(short({ REG: 65 }), /paid part of REG/);
  assert.match(short({ 'L-0009': 75 }), /paid part of L-0009/);
  assert.match(short({ 'L-0004': 75 }, calls.map((c) => ({ ...c, amount: 0 })), 0), /paid part of L-0004/);
  assert.match(short({ 'L-0004': 75, 'L-0005': 10 }, [...calls, { id: 'L-0005', open: true, amount: 75 }]), /paid part of L-0005\./, 'only the real part payment is named');
  // The other refusals still come first or after as before: the joining fee paid, a closed contribution, missing credit.
  assert.match(r.undoPlan({ credit: 0 }, { ...p, applied: { ...applied, paid: ['REG'] } }, calls, 75).error, /joining fee/);
  assert.match(r.undoPlan({ credit: 0, calls: { 'L-0003': 'paid' } }, p, [{ ...calls[0], open: false }, calls[1]], 75).error, /L-0003, which is closed/);
  assert.match(r.undoPlan({ bp: 'BP-0910', credit: 0, calls: { 'L-0003': 'paid' } }, { ...p, applied: { ...applied, credit: 20 } }, calls, 75).error, /BP-0910 does not have R20 credit left/);
});

test('the same slip: the same amount on the same date at the same minute, whoever it was filed under', () => {
  const facts = { amounts: [75, 1075], dates: ['2026-12-03'], times: ['10:06'] };
  const o = (no, read, extra) => ({ no, bp: 'BP-0002', amount: 75, status: 'confirmed', proofRead: read, ...extra });
  const others = [
    o('P-0001', { amounts: [75], dates: ['2026-12-03'], times: ['10:06'] }),
    o('P-0002', { amounts: [75], dates: ['2026-12-03'], times: ['10:07'] }), // another minute
    o('P-0003', { amounts: [65], dates: ['2026-12-03'], times: ['10:06'] }), // another amount
    o('P-0004', { amounts: [75], dates: ['2026-12-02'], times: ['10:06'] }), // another day
    o('P-0005', { amounts: [75], dates: ['2026-12-03'], times: ['10:06'] }, { status: 'rejected' }),
    o('P-0006', { amounts: [75], dates: ['2026-12-03'], times: ['10:06'] }, { status: 'undone' }),
    o('P-0007', null),
    o('P-0009', { amounts: [75], dates: ['2026-12-03'], times: ['10:06'] }), // the payment itself
  ];
  assert.deepStrictEqual(r.sameSlip('P-0009', facts, others).map((x) => x.no), ['P-0001']);
  assert.deepStrictEqual(r.sameSlip('P-0009', { amounts: [75], dates: ['2026-12-03'], times: [] }, others), [], 'no time read: nothing to match on');
});

test('a member brought back owes the closed contributions missed while away, oldest first', () => {
  const member = { bp: 'BP-0136', status: 'left', joinedAt: '2026-09-01T10:00:00Z', leftAt: '2026-11-10T10:00:00Z', regFee: { status: 'paid' }, calls: { 'L-0001': 'paid' }, arrears: { 'L-0004': { amount: 65 } } };
  const calls = [
    { id: 'L-0005', open: false, openedAt: '2026-11-20', closedAt: '2026-11-28T10:00:00Z' }, // closed while away
    { id: 'L-0001', open: false, openedAt: '2026-10-01', closedAt: '2026-10-10T10:00:00Z' }, // paid
    { id: 'L-0002', open: false, openedAt: '2026-10-20', closedAt: '2026-10-28T10:00:00Z' }, // closed before leaving, not owed then
    { id: 'L-0003', open: false, openedAt: '2026-11-01', closedAt: '2026-11-10T10:00:00Z', removedAtClose: ['BP-0136'] }, // removed for not paying it
    { id: 'L-0004', open: false, openedAt: '2026-11-05', closedAt: '2026-11-20T10:00:00Z' }, // already kept owing
    { id: 'L-0006', open: true, openedAt: '2026-12-01' }, // open: owedItems lists it
  ];
  assert.deepStrictEqual(r.missedWhileAway(member, calls, society).map((c) => c.id), ['L-0003', 'L-0005']);
  assert.deepStrictEqual(r.missedWhileAway({ ...member, regFee: { status: 'unpaid' } }, calls, society), [], 'never paid the fee: owed no contributions');
  assert.deepStrictEqual(r.missedWhileAway({ ...member, regFee: { status: 'unpaid' } }, calls, { ...society, regFee: 0 }).map((c) => c.id), ['L-0003', 'L-0005']);
});

test('a death soon after a member came back is flagged', () => {
  const person = { role: 'Main member' };
  const member = { status: 'active', cell: '0821234567', rejoinedAt: '2026-11-01T10:00:00Z' };
  const now = Date.parse('2026-12-04T10:00:00Z');
  assert.ok(r.requestReview({ member, person, dod: '2026-12-01', claimantCell: '0821234567', now }).warn.some((w) => /came back after leaving on 2026-11-01/.test(w)));
  assert.ok(r.requestReview({ member, person, dod: '2027-03-01', claimantCell: '0821234567', now: Date.parse('2027-03-02') }).ok.some((w) => /came back/.test(w)));
});

test('re-open an undone payment (2.15.0): a fresh check, the undo kept, money not counted again; never one undone as a double', () => {
  const at = new Date('2026-12-08T09:00:00Z'), A = { name: 'Admin A', email: 'a@test.local' };
  const p = { no: 'P-0950', bp: 'BP-0950', amount: 75, items: ['L-0001'], status: 'undone', decidedBy: 'Admin B', decidedByEmail: 'b@test.local', decidedAt: new Date('2026-12-07'),
    applied: { paid: ['L-0001'], credit: 0, parts: { reg: 0, contrib: 75, ahead: 0, extra: 0 } }, undoneBy: 'Admin C', undoneByEmail: 'c@test.local', undoneAt: new Date('2026-12-08'),
    undoneReason: 'wrong amount', undoOwes: ['L-0001'], checks: 'Slip matches', fixes: [{ what: 'paid date' }] };
  const { update: u, error } = r.reopenUndone(p, A, 'The slip shows R150', at);
  assert.strictEqual(error, undefined);
  assert.deepStrictEqual([u.status, u.decidedBy, u.decidedByEmail, u.decidedAt, u.applied, u.round], ['to-check', null, null, null, null, 2]);
  assert.deepStrictEqual([u.earlier.length, u.earlier[0].round, u.earlier[0].amount, u.earlier[0].confirmedBy, u.earlier[0].undoneBy, u.earlier[0].undoneReason], [1, 1, 75, 'Admin B', 'Admin C', 'wrong amount']);
  assert.deepStrictEqual(u.fixes.at(-1), { what: 're-opened', was: 'undone', now: 'to-check', reason: 'The slip shows R150', by: 'Admin A', byEmail: 'a@test.local', at });
  assert.strictEqual(u.fixes.length, 2);
  assert.deepStrictEqual([u.reopened.by, u.reopened.was, u.reopened.wasDecidedBy], ['Admin A', 'undone', 'Admin B']);
  assert.match(u.checks, /^Slip matches; Re-opened by Admin A after Admin C undid it \(wrong amount\): The slip shows R150\. Its money counts again only when a different admin confirms it\. Admin A cannot confirm it\.$/);
  for (const k of ['undoneBy', 'undoneAt', 'undoneReason', 'amount', 'items', 'credit', 'calls']) assert.ok(!(k in u), `${k} is not changed`);
  // The two-admin rule: the admin who re-opened it cannot confirm it; one who changed its amount cannot either; others can.
  const now = { ...p, ...u };
  assert.match(r.confirmBlock('a@test.local', now), /You re-opened this payment/);
  assert.match(r.confirmBlock('b@test.local', { ...now, amountFixedBy: { by: 'Admin B', byEmail: 'b@test.local' } }), /You changed the amount/);
  assert.strictEqual(r.confirmBlock('d@test.local', now), '');
  // Undone a second time and re-opened again: round 3, both earlier rounds kept. In one go ("Undo and check it again"), it says so.
  const twice = r.reopenUndone({ ...now, status: 'undone', amount: 150, undoneBy: 'Admin D' }, { name: 'Admin D', email: 'd@test.local' }, 'still wrong', at, { atOnce: true }).update;
  assert.deepStrictEqual([twice.round, twice.earlier.map((e) => [e.round, e.amount])], [3, [[1, 75], [2, 150]]]);
  assert.match(twice.checks, /Undone and sent back to check by Admin D: still wrong\..*Admin D cannot confirm it\.$/);
  // Refused: undone as a double of another payment (that money is counted there), or not undone.
  assert.strictEqual(r.reopenUndone({ ...p, undonePair: 'P-0949' }, A, 'try', at).error, 'This was undone as a double of P-0949; record a new payment instead.');
  for (const st of ['confirmed', 'to-check', 'rejected']) assert.match(r.reopenUndone({ ...p, status: st }, A, 'try', at).error, /Only an undone payment/);
});

test('the name check on a death certificate (2.17.0): the exact surname and at least one first name', () => {
  const cert = (surname, names) => ({ surname, names });
  const k = (l, s, n) => r.certNameCheck(l, cert(s, n));
  // The owner's examples.
  const florence = k('Florence Simelane', 'SIMELANE', 'ZILOILE FLORRA');
  assert.deepStrictEqual([florence.fits, florence.result, florence.surname, florence.first], [false, 'mismatch', true, 0], 'Florence and Florra are different names');
  assert.strictEqual(r.nameCheckText(florence), 'Name does not match. List: Florence Simelane. Certificate: SIMELANE, ZILOILE FLORRA. The surname matches; no first name matches.');
  assert.strictEqual(r.nameDiff(florence), 'first');
  assert.ok(r.certNameFits('Thandi Grace Mokoena', cert('MOKOENA', 'GRACE NOMSA')), 'one of the two first names is enough');
  assert.strictEqual(r.nameCheckText(k('Thandi Grace Mokoena', 'MOKOENA', 'GRACE')), 'Names match');
  const wrong = k('Thandi Grace Mokoena', 'NKOSI', 'THANDI GRACE');
  assert.deepStrictEqual([wrong.result, wrong.surname, wrong.first, r.nameDiff(wrong)], ['mismatch', false, 2, 'surname']);
  assert.match(r.nameCheckText(wrong), /The surname does not match\.$/);
  assert.strictEqual(r.nameDiff(k('Thandi Mokoena', 'NKOSI', 'LERATO')), 'both');
  // A surname must be exact (no typing slip); a first name of more than 3 letters may have one.
  assert.strictEqual(k('Sipho Mokoena', 'MOKWENA', 'SIPHO').result, 'mismatch', 'Mokoena and Mokwena are different surnames');
  assert.strictEqual(k('Sipho Mokoena', 'MOKOEN', 'SIPHO').result, 'mismatch');
  assert.ok(r.certNameFits('Ntombifuti Ngcamu', cert('NGCAMU', 'NTOMBIFUTHI NOMUSA')));
  assert.ok(r.certNameFits('Lwazi Zulu', cert('ZULU', 'LWAZE THEMBA')), 'one letter different in a first name');
  assert.ok(!r.certNameFits('Lwazi Zulu', cert('ZULU', 'LWANDE THEMBA')));
  assert.ok(!r.certNameFits('Bo Dube', cert('DUBE', 'BA')), 'no slip in a short word');
  // Case, accents, hyphens and apostrophes do not count; a surname of several words is matched whole.
  assert.ok(r.certNameFits('Zodwa Ndlovu-Khumalo', cert('NDLOVU KHUMALO', 'ZODWA')));
  assert.ok(r.certNameFits('Zodwa Ndlovu Khumalo', cert('NDLOVU-KHUMALO', 'ZODWA')), 'a double surname typed with a space on the list');
  assert.ok(r.certNameFits("Nomsa N'wamitwa", cert('NWAMITWA', 'NOMSA')));
  assert.ok(r.certNameFits('Rene Mabuza', cert('Mabuza', 'René')));
  assert.ok(r.certNameFits('Johan van der Merwe', cert('VAN DER MERWE', 'JOHAN PIETER')), 'van der is part of the surname');
  // An initial is not a first name; a list with no first name, or a certificate read without one part, cannot be checked.
  assert.strictEqual(k('T Mokoena', 'MOKOENA', 'THANDI').result, 'incomplete');
  assert.strictEqual(k('Mokoena', 'MOKOENA', 'THANDI').why, 'list');
  assert.strictEqual(k('Thandi Mokoena', 'MOKOENA', '').why, 'certificate');
  assert.match(r.nameCheckText(k('Thandi Mokoena', '', 'THANDI')), /^Name cannot be checked\./);
  // One typed line: the last word is the surname.
  assert.ok(r.certNameFits('Sihle Ngcobo', 'SIHLE VUSI NGCOBO'));
  assert.ok(!r.certNameFits('Sihle Ngcobo', 'NGCOBO SIHLE'));
});

test('the name check: differences that may be the same person are soft (held, never a suggested rejection)', () => {
  const k = (l, s, n) => r.certNameCheck(l, { surname: s, names: n });
  const cases = [
    ['Mokoena Thandi', 'MOKOENA', 'THANDI', /different order/], // the list in swapped order
    ['Thandi Dlamini-Zulu', 'ZULU', 'THANDI', /double surname/], // one part of a double surname on the certificate
    ['Thandi Zulu', 'DLAMINI-ZULU', 'THANDI', /double surname/], // ... or on the list
    ['Johan van der Merwe', 'MERWE', 'JOHAN', /double surname/], // the particles are part of the surname
    ['Thandi Mokoena', 'MOKOENA', 'THANDIWE', /short form/], // a short form of a first name
    ['Nomvula Testfour', 'TESTFOUR', 'NOMVULANDI', /short form/],
  ];
  for (const [l, s, n, why] of cases) {
    const x = k(l, s, n);
    assert.deepStrictEqual([x.fits, x.result], [false, 'soft'], l);
    assert.match(x.why, why, l);
    assert.match(r.nameCheckText(x), /^Names are close, but do not match exactly .* Look at the certificate carefully: it may have been misread\.$/);
  }
  assert.strictEqual(k('Nomsa Dube', 'DUBE', 'NOMUSA').result, 'match', 'Nomsa and Nomusa: one letter, a slip in a first name');
  assert.strictEqual(k('Thandi Mokoena', 'NKOSI', 'THANDIWE').result, 'mismatch', 'a short form does not help a wrong surname');
});

test('the robot read and the name check: any mismatch puts an open request on a name hold; the robot never rejects', () => {
  const req = (x = {}) => ({ no: 'C-0009', status: 'pending', person: 'Florence Simelane', ...x });
  const rr = (confidence, surname = 'SIMELANE', names = 'ZILOILE FLORRA') => ({ surname, names, confidence });
  for (const c of ['high', 'medium', 'low']) {
    const x = r.robotNameCheck(req(), rr(c));
    assert.deepStrictEqual([x.nameCheck.result, x.nameCheck.flag, x.hold && x.hold.by, x.hold && x.hold.diff], ['mismatch', 'Name may not match — check the certificate', r.NAME_CHECK_BY, 'first'], c);
    assert.ok(!('reject' in x), 'there is no rejection by the robot');
  }
  const soft = r.robotNameCheck(req({ person: 'Thandi Mokoena' }), rr('high', 'MOKOENA', 'THANDIWE'));
  assert.deepStrictEqual([soft.hold.result, soft.nameCheck.flag], ['soft', 'Names are close — check the certificate']);
  const ok = r.robotNameCheck(req(), rr('high', 'SIMELANE', 'FLORENCE ZILOILE'));
  assert.deepStrictEqual([ok.hold, ok.nameCheck.text], [null, 'Names match']);
  assert.strictEqual(r.robotNameCheck(req(), rr('high', 'SIMELANE', '')).hold.result, 'incomplete', 'a read with no first names is held too');
  assert.ok(r.robotNameCheck(req({ status: 'disputed' }), rr('low')).hold, 'disputed is still open');
  assert.ok(r.robotNameCheck(req({ firstApproval: { by: 'Admin A' } }), rr('low')).hold, 'a first approval does not protect it');
  for (const x of [{ status: 'approved' }, { status: 'paid' }, { status: 'rejected' }, { nameHold: { by: 'Admin A' } }, { nameCleared: { by: 'Admin A' } }]) {
    assert.strictEqual(r.robotNameCheck(req(x), rr('high')).hold, null, JSON.stringify(x));
  }
});

test('a new death certificate (2.17.2): the old file and everything about it go to the history; the names decide the hold', () => {
  const A = { name: 'Admin A', email: 'a@example.com' }, at = new Date('2026-12-09T10:00Z');
  const hold = { ...r.nameHoldFor(r.certNameCheck('Florence Simelane', { surname: 'SIMELANE', names: 'ZILOILE FLORRA' }), r.NAME_CHECK_BY), rejectAsk: { by: 'Admin B', byEmail: 'b@example.com' } };
  const req = (x = {}) => ({ no: 'C-0009', bp: 'BP-0104', status: 'pending', person: 'Florence Simelane', file: 'societies/s/requests/C-0009/old.pdf', certHash: 'h-old',
    checks: 'Claimant cellphone differs from login cellphone; Same certificate file as C-0002 (BP-0102, Made Up)', robotRead: { surname: 'SIMELANE', names: 'ZILOILE FLORRA', confidence: 'high' },
    nameCheck: { result: 'mismatch' }, nameHold: hold, phoneOpen: true, phoneFamily: { kind: 'hold', at }, firstApproval: { by: 'Admin B', email: 'b@example.com' }, ...x });
  const f = (same = []) => ({ path: 'societies/s/requests/C-0009/new.jpg', certHash: 'h-new', reason: 'Family sent the right certificate on WhatsApp', same, at });
  // Names that match: the hold ends (kept as nameCleared, via the new certificate), "Phone the family" closes.
  const k = r.certNameCheck('Florence Simelane', { surname: 'SIMELANE', names: 'FLORENCE ZILOILE' });
  const up = r.certReplaceUpdate(req(), k, A, f());
  assert.deepStrictEqual([up.file, up.certHash, up.nameHold, up.robotRead, up.nameCheck, up.firstApproval, up.phoneOpen], ['societies/s/requests/C-0009/new.jpg', 'h-new', null, null, null, null, false]);
  assert.deepStrictEqual([up.nameCleared.by, up.nameCleared.byEmail, up.nameCleared.via, up.nameCleared.was.rejectAsk.by, up.nameCleared.certNames], ['Admin A', 'a@example.com', r.NEW_CERT, 'Admin B', 'FLORENCE ZILOILE']);
  assert.deepStrictEqual([up.phoneFamily.kind, up.phoneFamily.ended.by], ['hold', 'Admin A']);
  assert.strictEqual(up.checks, 'Claimant cellphone differs from login cellphone', 'the old file\'s "same file" warning goes with it');
  const h = up.certFiles[0];
  assert.deepStrictEqual([up.certFiles.length, h.file, h.certHash, h.by, h.byEmail, h.reason, h.newFile, h.result], [1, 'societies/s/requests/C-0009/old.pdf', 'h-old', 'Admin A', 'a@example.com', 'Family sent the right certificate on WhatsApp', 'societies/s/requests/C-0009/new.jpg', 'match']);
  assert.deepStrictEqual([h.old.robotRead.names, h.old.nameHold.rejectAsk.by, h.old.firstApproval.by, h.old.nameCheck.result], ['ZILOILE FLORRA', 'Admin B', 'Admin B', 'mismatch'], 'kept in the history');
  // Names that do not match: (still) on a name hold, with the new names and the reason; any "misread" clearance of the old file ends.
  const no = r.certNameCheck('Florence Simelane', { surname: 'SIMELANE', names: 'NOMSA' });
  const held = r.certReplaceUpdate(req({ nameHold: null, nameCleared: { by: 'Admin B', byEmail: 'b@example.com' }, phoneOpen: false }), no, A, f(['Same certificate file as C-0003 (BP-0105, Made Up Two)']));
  assert.deepStrictEqual([held.nameHold.by, held.nameHold.certNames, held.nameHold.via, held.nameHold.reason, held.nameHold.rejectAsk, held.nameCleared, held.phoneOpen, held.phoneFamily.kind],
    ['Admin A', 'NOMSA', r.NEW_CERT, 'Family sent the right certificate on WhatsApp', undefined, null, true, 'hold']);
  assert.match(held.nameHold.why, /^Name does not match\. List: Florence Simelane\. Certificate: SIMELANE, NOMSA\./);
  assert.strictEqual(held.checks, 'Claimant cellphone differs from login cellphone; Same certificate file as C-0003 (BP-0105, Made Up Two)', 'the new file is flagged, never silently');
  assert.strictEqual(held.certFiles[0].old.nameCleared.by, 'Admin B');
  // A second replacement adds to the history; a request with no hold and names that match gets no "Phone the family" change.
  const twice = r.certReplaceUpdate(req({ certFiles: up.certFiles, nameHold: null, phoneOpen: false, phoneFamily: undefined }), k, { name: 'Admin C', email: 'c@example.com' }, f());
  assert.deepStrictEqual([twice.certFiles.length, twice.certFiles[1].by, twice.nameCleared.was, 'phoneOpen' in twice], [2, 'Admin C', null, false]);
  // The robot never holds it again after an admin's check of the new file (as after "Robot misread").
  assert.strictEqual(r.robotNameCheck({ ...req(), ...up }, { surname: 'SIMELANE', names: 'NOMSA', confidence: 'high' }).hold, null);
  // Whoever replaced a certificate on the request does not give the final approval.
  assert.deepStrictEqual([r.replacedCert(twice, 'a@example.com'), r.replacedCert(twice, 'c@example.com'), r.replacedCert(twice, 'b@example.com'), r.replacedCert({}, 'a@example.com')], [true, true, false, false]);
});

test('the member sees a name hold, and why a request was not accepted for the names, and nothing more', () => {
  // 2.18.0: while held, the member sees both names (their list, and the certificate as read: first names, then the surname), so a
  // family can spot a wrong file; never who held it, the robot's confidence or what the admins wrote.
  const hold = { by: r.NAME_CHECK_BY, byEmail: 'a@example.com', list: 'Made Up Person', certSurname: 'PERSON', certNames: 'OTHER NAME', why: 'Name does not match.', diff: 'first',
    rejectAsk: { by: 'Admin A', byEmail: 'a@example.com', reason: 'Family says it is right' }, disagreements: [{ by: 'Admin B', reason: 'Misread' }] };
  const held = r.memberRequestView({ no: 'C-0009', status: 'pending', person: 'Made Up Person', nameHold: hold, phoneFamily: { calls: [{ by: 'Admin B', answer: 'no-answer' }] } }, null);
  assert.deepStrictEqual([held.status, held.why, held.listName, held.certName], ['pending', 'name-hold', 'Made Up Person', 'OTHER NAME PERSON']);
  assert.deepStrictEqual(Object.keys(held).sort(), ['amount', 'canLetter', 'certName', 'checked', 'due', 'letter', 'listName', 'no', 'paid', 'person', 'received', 'status', 'why']);
  for (const secret of ['Admin', 'System', 'example.com', 'Family says', 'Misread', 'no-answer', 'does not match']) assert.ok(!JSON.stringify(held).includes(secret), `left out: ${secret}`);
  assert.deepStrictEqual([r.memberRequestView({ no: 'C-0009', status: 'pending', person: 'Made Up Person', nameHold: { result: 'incomplete' } }, null).certName], [''], 'nothing read: no name');
  const x = { no: 'C-0009', status: 'rejected', rejectedFor: r.NAME_MISMATCH, person: 'Made Up Person', rejectedBy: 'Admin A and Admin B', certSurnameRead: 'PERSON', certNamesRead: 'OTHER NAME', nameDiff: 'first' };
  const v = r.memberRequestView(x, null);
  assert.deepStrictEqual([v.status, v.why, v.listName, v.certName, v.diff], ['rejected', 'name', 'Made Up Person', 'OTHER NAME PERSON', 'first']);
  assert.ok(!JSON.stringify(v).includes('Admin'), 'not who decided');
  assert.strictEqual(r.memberRequestView({ ...x, nameDiff: 'odd' }, null).diff, 'both');
  assert.strictEqual(r.memberRequestView({ ...x, rejectedFor: null }, null).why, undefined);
  assert.strictEqual(r.requestStatusText('pending', { nameHold: {} }), r.NAME_HOLD_TEXT);
  assert.strictEqual(r.requestStatusText('rejected', x), r.NAME_MISMATCH_TEXT);
  assert.strictEqual(r.requestStatusText('rejected', {}), 'Not approved. An admin will contact you to explain.');
  for (const w of ['fraud', 'rejected', 'denied', 'failed', 'claim', 'payout', 'blame']) assert.ok(!new RegExp('\\b' + w, 'i').test(r.NAME_HOLD_TEXT + r.NAME_MISMATCH_TEXT), w);
  // 2.17.1 (the owner): only the certificate counts. The hold says the rule and what to do; it never asks for other papers to
  // prove who the person was, and never suggests that a phone call settles it.
  assert.match(r.NAME_HOLD_TEXT, /must match your family list: the surname and at least one first name/);
  assert.match(r.NAME_HOLD_TEXT, /wrong or unclear file/);
  assert.ok(!/known by another name|same person|ID or other papers/i.test(r.NAME_HOLD_TEXT));
  assert.match(r.NAME_MISMATCH_TEXT, /^We are sorry for your loss\. .*report the death again with the right certificate\./);
});

test('the name texts members see are the same in the member app and on the server, and translated in every language', async () => {
  const { readFileSync } = await import('node:fs');
  const app = readFileSync(new URL('../../web/member/app.js', import.meta.url), 'utf8');
  // 2.18.0: Your requests shows a hold in its own gold box ("The names do not match yet", the rule in one sentence, both names);
  // "Check a request with its number" still shows the server's hold sentence, translated the same way.
  for (const k of ['The names do not match yet', 'We are checking the names on the death certificate. They must match your family list: the same surname and at least one first name.']) {
    assert.ok(app.includes(`t('${k}'`), k);
    for (const w of ['fraud', 'rejected', 'denied', 'claim', 'payout', 'blame']) assert.ok(!new RegExp('\\b' + w, 'i').test(k), w);
  }
  for (const code of ['zu', 'xh', 'st', 'tn']) {
    const d = (await import(`../../web/member/lang/${code}.js`)).default;
    for (const k of [r.NAME_HOLD_TEXT, r.NAME_MISMATCH_TEXT]) assert.ok(d[k] && d[k].includes('{no}'), `${code}: ${k.slice(0, 40)}`);
  }
});

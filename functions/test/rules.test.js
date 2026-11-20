// Copyright (c) 2026 Khaya Madlala. All rights reserved.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const r = require('../src/rules');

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
});

test('privacy notice version must match', () => {
  assert.ok(!r.popiaOk(active, society));
  assert.ok(r.popiaOk({ ...active, popia: { version: '2026-11' } }, society));
  assert.ok(!r.popiaOk({ ...active, popia: { version: '2026-10' } }, society));
});

test('dates: no future dates, no very old dates', () => {
  assert.ok(r.validPastDate('2026-11-01', 2020));
  assert.ok(!r.validPastDate('2099-01-01', 2020));
  assert.ok(!r.validPastDate('2019-12-31', 2020));
  assert.ok(!r.validPastDate('01/11/2026', 2020));
});

test('request checks flag late listing, other cellphone and on-hold support', () => {
  const person = { role: 'Dependent', addedAt: '2026-11-10T10:00:00Z', name: 'X' };
  const c = r.requestChecks({ member: { ...active, onHold: { since: '2026-11-01T00:00:00Z', callId: 'L-0002' } }, person, dod: '2026-11-05', claimantCell: '0830000000' });
  assert.strictEqual(c.length, 3);
  assert.deepStrictEqual(r.requestChecks({ member: active, person: { role: 'Main member' }, dod: '2026-11-05', claimantCell: '0821234567' }), []);
});

test('surname matching forgives one typing mistake only', () => {
  assert.ok(r.similarName('Mokoena', 'mokoena'));
  assert.ok(r.similarName('Mokoena', 'Mokoen'));
  assert.ok(r.similarName('Dlamini', 'Dlamni'));
  assert.ok(!r.similarName('Dlamini', 'Nkosi'));
  assert.ok(!r.similarName('Ndlovu', 'Ndlovuu x'));
});

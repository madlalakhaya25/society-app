// Copyright (c) 2026 Khaya Madlala. All rights reserved.
import test from 'node:test';
import assert from 'node:assert';
import { prepare, slipsToArchive, ARCHIVE_DAYS } from '../../supabase/functions/api/lib/migrate.js';

const data = {
  members: [
    { bp: 'BP-0001', name: 'Thandi', surname: 'Testone', cell: '082 123 4567', status: 'active', joined: '2026-10-28', feePaid: true, feePayment: 'P-0003', popia: '2026-11',
      invite: { group: 'A', sent: true, at: '2026-11-01T09:00:00+02:00', by: 'Khaya' }, family: [{ role: 'Next of kin', name: 'Sipho', surname: 'Testone', relationship: 'Son', cell: '0831112222', since: '2026-10-29' }, { role: 'Dependent', name: 'Ayanda', surname: 'Testone', relationship: 'Daughter' }] },
    { bp: 'BP-0002', name: 'Lindi', surname: 'Testtwo', cell: '0841230000', status: 'left', leftOn: '2026-11-10', leftReason: 'Moved away' },
    { bp: 'BP-0002', name: 'Duplicate', surname: 'Row', cell: '0841230000' },
    { bp: 'BP-0003', name: 'No', surname: 'Code', cell: 'bad', invite: { group: 'D', sent: false, reminded: true }, familyOpenUntil: '2099-01-01T00:00:00Z' },
  ],
  codes: { 'BP-0001': '1234', 'BP-0002': '5678' },
  payments: [{ no: 'P-0003', bp: 'BP-0001', items: 'REG', amount: 65, status: 'Confirmed', received: '2026-11-04T10:21:45Z' }, { no: 'P-0010', bp: 'BP-0001', items: 'REG, L-0001', amount: 130, status: 'To check' }, { no: 'junk' }],
  requests: [{ no: 'C-0001', bp: 'BP-0001', person: 'Sipho Testone', status: 'Pending approval', phoned: 'Yes' }],
};

test('import maps members, families, codes, payments and requests', async () => {
  const p = await prepare('demo', data, 'pepper');
  assert.deepStrictEqual(p.members.map((m) => [m.bp, m.status]), [['BP-0001', 'active'], ['BP-0002', 'left'], ['BP-0003', 'active']]);
  const m1 = p.members[0];
  assert.strictEqual(m1.cell, '0821234567');
  assert.deepStrictEqual(m1.family.map((f) => [f.name, f.role, f.cell]), [['Sipho Testone', 'next-of-kin', '0831112222'], ['Ayanda Testone', 'dependent', '']]);
  assert.deepStrictEqual([m1.regFee.status, m1.popia.version], ['paid', '2026-11']);
  assert.deepStrictEqual(Object.keys(p.hashes).sort(), ['BP-0001', 'BP-0002']);
  assert.notStrictEqual(p.hashes['BP-0001'], '1234', 'codes are never stored as typed');
  assert.deepStrictEqual(p.payments.map((x) => [x.no, x.status, x.items.join('+')]), [['P-0003', 'confirmed', 'REG'], ['P-0010', 'to-check', 'REG+L-0001']]);
  assert.deepStrictEqual(p.requests.map((r) => [r.no, r.status, r.phoned]), [['C-0001', 'pending', true]]);
  assert.deepStrictEqual([p.members[0].invite.group, p.members[0].invite.by, !!p.members[0].invite.sentAt], ['A', 'Khaya', true], 'invite already sent is kept');
  assert.deepStrictEqual([p.members[2].invite, !!p.members[2].familyRemindedAt, !!p.members[2].familyOpenUntil], [{ group: 'D' }, true, true]);
  assert.deepStrictEqual(p.counters, { nextBp: 3, nextPay: 10, nextRequest: 1, nextCall: 0 });
  assert.ok(p.problems.some((x) => /duplicate/.test(x)));
  assert.ok(p.problems.some((x) => /BP-0003: no valid cellphone/.test(x)));
  assert.ok(p.problems.some((x) => /BP-0003: no secret code/.test(x)));
});

test('family ids are stable between runs, so a re-import does not shuffle people', async () => {
  const a = (await prepare('demo', data, 'pepper')).members[0].family.map((f) => f.id);
  const b = (await prepare('demo', data, 'pepper')).members[0].family.map((f) => f.id);
  assert.deepStrictEqual(a, b);
});

test('slip archive: only settled payments older than the archive age, oldest first, never ones without a file', () => {
  const now = Date.parse('2027-06-01T10:00:00Z'), day = 864e5;
  const old = (d) => new Date(now - d * day);
  const pays = [
    { no: 'P-0001', file: 'a.jpg', status: 'confirmed', decidedAt: old(ARCHIVE_DAYS + 5) },
    { no: 'P-0002', file: 'b.jpg', status: 'rejected', decidedAt: old(ARCHIVE_DAYS + 30) },
    { no: 'P-0003', file: 'c.jpg', status: 'confirmed', decidedAt: old(ARCHIVE_DAYS - 1) },
    { no: 'P-0004', file: 'd.jpg', status: 'to-check', receivedAt: old(200) },
    { no: 'P-0005', file: '', status: 'confirmed', decidedAt: old(300), driveUrl: 'https://drive.google.com/file/d/x/view' },
    { no: 'P-0006', file: 'f.jpg', status: 'confirmed', decidedAt: { $date: old(ARCHIVE_DAYS + 1).toISOString() } },
  ];
  assert.deepStrictEqual(slipsToArchive(pays, now).map((p) => p.no), ['P-0002', 'P-0001', 'P-0006']);
  assert.deepStrictEqual(slipsToArchive(pays, now, ARCHIVE_DAYS, 1).map((p) => p.no), ['P-0002']);
});

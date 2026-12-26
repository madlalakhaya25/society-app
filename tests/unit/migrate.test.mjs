// Copyright (c) 2026 Khaya Madlala. All rights reserved.
import test from 'node:test';
import assert from 'node:assert';
import { slipsToArchive, ARCHIVE_DAYS } from '../../supabase/functions/api/lib/migrate.js';

// 2.91.8: the import from the old app (prepare) is gone; its tests went with it.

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

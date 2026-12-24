// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// The 2.2 fraud and mistake checks (supabase/functions/api/lib/checks.js, guard.js; web/admin/slipmeta.js). Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import * as c from '../../supabase/functions/api/lib/checks.js';
import { adminChangeWaits, approversChangeWait, describe } from '../../supabase/functions/api/lib/guard.js';
import { pdfEditedNote, imageSoftware, imageEditedNote } from '../../web/admin/slipmeta.js';
import { factsFrom } from '../../web/admin/slipfacts.js';

test('changes to who controls the money: more power waits, less power does not', () => {
  assert.strictEqual(adminChangeWaits(null, 'limited'), true, 'a new admin');
  assert.strictEqual(adminChangeWaits({ role: 'limited' }, 'full'), true, 'limited to full');
  assert.strictEqual(adminChangeWaits({ role: 'full' }, 'limited'), false);
  assert.strictEqual(adminChangeWaits({ role: 'full' }, null), false, 'removing');
  assert.strictEqual(adminChangeWaits({ role: 'full' }, 'full'), false, 'a new name only');
  assert.strictEqual(approversChangeWait([]), false, 'the first list is set at once');
  assert.strictEqual(approversChangeWait([{ email: 'a@test.local' }]), true);
  assert.match(describe({ kind: 'approvers', by: 'Owner A', approvers: [{ name: 'Admin A' }, { name: 'Admin B' }] }), /Owner A asked to change who approves payouts to Admin A, Admin B/);
});

test('slips: dated before the contribution opened, paid to another account, near copies', () => {
  const calls = [{ id: 'L-0002', openedAt: new Date('2026-11-20T08:00:00Z') }];
  assert.match(c.slipBeforeCall(['2026-11-10'], ['L-0002'], calls), /Slip date 2026-11-10 is before L-0002 opened \(2026-11-20\)/);
  assert.strictEqual(c.slipBeforeCall(['2026-11-21'], ['L-0002'], calls), '');
  assert.strictEqual(c.slipBeforeCall(['2026-11-10'], ['L-0002', 'ADV1'], calls), '', 'paying ahead too: not only contributions');
  assert.strictEqual(c.slipBeforeCall([], ['L-0002'], calls), '', 'no date read');
  assert.match(c.accountNote(['1234'], '62 0000 5678'), /Paid to account …1234, not the society’s \(…5678\)/);
  assert.strictEqual(c.accountNote(['1234', '5678'], '6200005678'), '', 'the payer’s own account and the society’s');
  assert.strictEqual(c.accountNote(['1234'], ''), '', 'no society account set');
  assert.strictEqual(c.hamming('ffffffffffffffff', 'fffffffffffffff0'), 4);
  const others = [{ no: 'P-0001', phash: 'a1b2c3d4e5f60718', fileHash: 'x', status: 'confirmed', bp: 'BP-0001', amount: 75 },
    { no: 'P-0002', phash: 'a1b2c3d4e5f60718', fileHash: 'same', status: 'to-check' }, { no: 'P-0003', phash: '0f0f0f0f0f0f0f0f', fileHash: 'y', status: 'confirmed' }];
  assert.deepStrictEqual(c.nearCopies('P-0009', 'a1b2c3d4e5f60719', 'same', others).map((x) => x.no), ['P-0001'], 'the same file is caught elsewhere');
});

test('slips: the account paid into is read from the slip', () => {
  assert.deepStrictEqual(factsFrom('Paid to account 62812345678 R150').accounts, ['5678']);
  assert.deepStrictEqual(factsFrom('To: Acc no ****5678 Amount R75').accounts, ['5678']);
  assert.deepStrictEqual(factsFrom('Call 0821234567 R75').accounts, [], 'a cellphone number is not an account');
});

test('slips saved by editing software', () => {
  assert.match(pdfEditedNote({ Producer: 'Canva', Creator: 'Canva' }), /saved with Canva/);
  assert.match(pdfEditedNote({ Producer: 'iText', CreationDate: "D:20261201080000+02'00'", ModDate: "D:20261203120000+02'00'" }), /changed after it was made \(Thu, 3 Dec\b/);
  assert.strictEqual(pdfEditedNote({ Producer: 'Sample Bank statements', CreationDate: 'D:20261201080000', ModDate: 'D:20261201080100' }), '');
  // A tiny JPEG with an EXIF "Software" tag, and a PNG with a "Software" text chunk.
  const exif = (sw) => {
    const s = [...Buffer.from(sw + '\0')], tiff = [0x49, 0x49, 0x2a, 0, 8, 0, 0, 0, 1, 0, 0x31, 0x01, 2, 0, s.length, 0, 0, 0, 26, 0, 0, 0, 0, 0, 0, 0, ...s];
    const app1 = [...Buffer.from('Exif\0\0'), ...tiff];
    return new Uint8Array([0xff, 0xd8, 0xff, 0xe1, (app1.length + 2) >> 8, (app1.length + 2) & 255, ...app1, 0xff, 0xda]);
  };
  assert.strictEqual(imageSoftware(exif('Adobe Photoshop 25.0')), 'Adobe Photoshop 25.0');
  assert.match(imageEditedNote(exif('Adobe Photoshop 25.0')), /saved with Adobe Photoshop/);
  assert.strictEqual(imageEditedNote(exif('Android 14')), '', 'a phone camera');
  const txt = [...Buffer.from('Software\0PicsArt')], len = txt.length;
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0, 0, len, ...Buffer.from('tEXt'), ...txt, 0, 0, 0, 0]);
  assert.strictEqual(imageSoftware(png), 'PicsArt');
});

test('payouts: who the money goes to', () => {
  const member = { name: 'Thandi', surname: 'Testone', family: [{ name: 'Sipho Testone', role: 'next-of-kin' }, { name: 'Lerato Testone', role: 'dependent' }] };
  const request = { no: 'C-0001', claimant: 'Ayanda Example' };
  const admins = [{ name: 'Zola Adminperson' }];
  assert.deepStrictEqual(c.payeeFlags({ payee: 'Sipho Testone', request, member, admins, reused: [] }), [], 'the next of kin');
  assert.deepStrictEqual(c.payeeFlags({ payee: 'A. Example Ayanda', request, member, admins, reused: [] }), [], 'the claimant, either way round');
  assert.match(c.payeeFlags({ payee: 'Lerato Testone', request, member, admins, reused: [] })[0], /not the claimant, the member or the next of kin/);
  const f = c.payeeFlags({ payee: 'Zola Adminperson', request, member, admins, reused: [{ no: 'C-0002', person: 'Someone Else' }] });
  assert.strictEqual(f.length, 3);
  assert.match(f[1], /same name as admin Zola Adminperson/);
  assert.match(f[2], /also used on C-0002 \(for the late Someone Else\)/);
  assert.strictEqual(c.accountDigits('FNB 62-1234 5678'), '6212345678');
  assert.strictEqual(c.accountDigits('FNB 123'), '');
  const now = Date.parse('2026-12-04T10:00:00Z');
  const reqs = [{ no: 'C-0001', status: 'paid', paidVia: { name: 'Admin C' }, paidAt: new Date('2026-11-20'), paidAmount: 75 },
    { no: 'C-0002', status: 'paid', paidVia: { name: 'Admin C' }, paidAt: new Date('2026-12-01') },
    { no: 'C-0003', status: 'paid', paidVia: { name: 'Admin C' }, paidAt: new Date('2026-11-20'), payoutProof: { file: 'x' } }];
  assert.deepStrictEqual(c.onwardLate(reqs, now).map((x) => x.no), ['C-0001']);
});

test('claims: age on the ID, and added shortly before the death', () => {
  assert.strictEqual(c.idAge('4501015009087', '2026-11-20'), 81);
  assert.strictEqual(c.idAge('1001015009087', '2026-11-20'), 16);
  assert.strictEqual(c.idAge('9913325009087', '2026-11-20'), null, 'not a real date');
  assert.match(c.ageNote(81, 'Child'), /ID says age 81, listed as Child/);
  assert.match(c.ageNote(19, 'Mother'), /ID says age 19, listed as Mother/);
  assert.strictEqual(c.ageNote(81, 'Grandmother'), '');
  assert.strictEqual(c.ageNote(30, 'Son'), '');
  assert.match(c.addedShortlyBefore(new Date('2026-10-01T10:00:00Z'), '2026-11-20'), /Added to the family list 50 days before the death/);
  assert.strictEqual(c.addedShortlyBefore(new Date('2026-01-01'), '2026-11-20'), '');
  // 2.7.0: a name changed on the list shortly before the death, and the same name on another membership.
  assert.match(c.renamedShortlyBefore({ fixedAt: new Date('2026-11-10T10:00:00Z'), previousName: 'Made Up' }, '2026-11-20'), /Name changed on the family list 10 days before the death \(was Made Up\)/);
  assert.strictEqual(c.renamedShortlyBefore({ fixedAt: new Date('2026-01-01') }, '2026-11-20'), '');
  assert.strictEqual(c.renamedShortlyBefore({}, '2026-11-20'), '');
  // 2.17.0: a name changed after the death is always shown.
  assert.strictEqual(c.renamedShortlyBefore({ fixedAt: new Date('2026-11-25T10:00:00Z'), previousName: 'Made Up' }, '2026-11-20'), 'Name changed on the family list 5 days after the death (was Made Up)');
  const ms = [{ bp: 'BP-0001', name: 'Own', surname: 'Member', family: [{ name: 'Gogo Testname' }] },
    { bp: 'BP-0002', name: 'Gogo', surname: 'Testname', status: 'active', family: [] },
    { bp: 'BP-0003', name: 'X', surname: 'Y', family: [{ name: 'Testname  Gogo' }, { name: 'Other Person' }] },
    { bp: 'BP-0004', name: 'Z', surname: 'W', status: 'left', family: [{ name: 'Gogo Testname' }] },
    { bp: 'BP-0005', name: 'Q', surname: 'R', family: [{ name: 'Gogo Testname', deceasedAt: '2026-10-01' }] }];
  assert.deepStrictEqual(c.listedElsewhere('Gogo Testname', 'BP-0001', ms), ['Same name as main member BP-0002: maybe one person on two memberships', "Same name on BP-0003's family list: maybe one person on two memberships"]);
  assert.deepStrictEqual(c.listedElsewhere('Gogo', 'BP-0001', ms), [], 'one word is not enough');
});

test('people listed twice: the same ID number, or the same names', () => {
  const ms = [{ bp: 'BP-0002', name: 'Thandi', surname: 'Testone', status: 'active', idHash: 'h1' },
    { bp: 'BP-0007', name: 'Thandi', surname: 'Other', status: 'active', idHash: 'h1' },
    { bp: 'BP-0009', name: 'testone', surname: 'THANDI', status: 'waiting' },
    { bp: 'BP-0011', name: 'Thandi', surname: 'Testone', status: 'left' }];
  assert.deepStrictEqual(c.samePeople(ms), [{ a: 'BP-0002', b: 'BP-0007', why: 'same ID number' }, { a: 'BP-0002', b: 'BP-0009', why: 'same names and surname' }]);
  assert.deepStrictEqual(c.samePeople(ms, ['BP-0002|BP-0007']).map((x) => x.b), ['BP-0009'], 'marked as not the same');
});

test('money: statements that do not carry on; confirmed payments are no longer a warning (2.11.2)', () => {
  // A confirmed payment is taken as received (it may be in the bank under another name, or in a cash deposit). The bank
  // statement check still lists app payments with no bank line (section E, tests/unit/reconcile.test.mjs), but there is no standing check.
  assert.strictEqual(c.notSeenInBank, undefined);
  assert.strictEqual(c.perAdmin, undefined);
  const saved = [{ from: '2026-10-01', to: '2026-10-31', opening: 100, closing: 500 }];
  assert.deepStrictEqual(c.continuity(saved, { from: '2026-11-01', to: '2026-11-30', opening: 500, closing: 800 }), []);
  assert.match(c.continuity(saved, { from: '2026-11-01', to: '2026-11-30', opening: 450 })[0], /Opening balance R450 does not match the closing balance R500 /);
  assert.match(c.continuity(saved, { from: '2026-11-15', to: '2026-11-30', opening: 500 })[0], /No statement saved for 2026-11-01 to 2026-11-14/);
  assert.deepStrictEqual(c.continuity([], { from: '2026-11-01', to: '2026-11-30' }), []);
});

test('death certificates: deleted a set time after the family was paid', () => {
  const now = Date.parse('2026-12-04T10:00:00Z');
  const reqs = [{ no: 'C-0001', status: 'paid', file: 'a.pdf', paidAt: new Date('2025-10-01') }, { no: 'C-0002', status: 'paid', file: 'b.pdf', paidAt: new Date('2026-11-01') },
    { no: 'C-0003', status: 'paid', file: 'c.pdf', paidAt: new Date('2025-10-01'), fileDeletedAt: new Date() }, { no: 'C-0004', status: 'rejected', file: 'd.pdf' }];
  assert.deepStrictEqual(c.certsDue(reqs, 12, now).map((x) => x.no), ['C-0001']);
  assert.deepStrictEqual(c.certsDue(reqs, 0, now), [], 'switched off');
});

test('2.76.0: a certificate also goes a set time after its request was not accepted, never while a request is open', () => {
  const now = Date.parse('2027-07-01T10:00:00Z'), old = new Date('2026-12-01'), late = new Date('2027-06-01');
  const r = (no, status, more) => ({ no, status, file: `${no}.pdf`, ...more });
  const due = (list) => c.certsDue(list, 6, now).map((x) => x.no);
  assert.deepStrictEqual(due([r('C-1', 'rejected', { rejectedAt: old }), r('C-2', 'rejected', { rejectedAt: late, receivedAt: old })]), ['C-1']);
  assert.deepStrictEqual(due([r('C-3', 'rejected', { receivedAt: old, migratedAt: old }), r('C-4', 'rejected', { receivedAt: old, updatedAt: late })]), ['C-3'], 'an old one with no rejected day: the last day known');
  assert.deepStrictEqual(due(['pending', 'approved', 'checking'].map((s, i) => r(`C-${i}`, s, { receivedAt: old, updatedAt: old, paidAt: old, rejectedAt: old }))), [], 'open');
  assert.deepStrictEqual(due([r('C-5', 'rejected')]), [], 'no day known: kept');
  assert.deepStrictEqual(due([{ no: 'C-6', status: 'paid', paidAt: old, file: null, certFiles: [{ file: 'first.pdf' }] }]), ['C-6'], 'one an admin replaced is still kept');
  assert.deepStrictEqual(due([{ no: 'C-7', status: 'paid', paidAt: old, file: null, fileDeletedAt: old, certFiles: [{ file: null }] }]), []);
});

test('2.17.0: a name on a family list that only two full admins may change', async () => {
  const { nameLocked } = await import('../../supabase/functions/api/lib/adminfamily.js');
  assert.strictEqual(nameLocked({ name: 'Made Up' }), '');
  assert.strictEqual(nameLocked({ deceasedAt: '2026-11-20' }), 'has passed away');
  assert.strictEqual(nameLocked({ requestNo: 'C-0009' }), 'has a support request (C-0009)');
  assert.match(nameLocked({ nameRejectedNo: 'C-0009' }), /not accepted because the names did not match \(C-0009\)/);
});

test('a certificate an admin replaced (2.17.2) is deleted with the request\'s own, months after the family was paid', () => {
  const at = new Date('2027-12-01');
  const r = { file: 'cert-new.jpg', certFiles: [{ file: 'cert-old.pdf', by: 'Admin A', reason: 'Right certificate on WhatsApp' }, { file: null, driveUrl: 'https://drive.google.com/x' }, { file: 'cert-new.jpg' }] };
  assert.deepStrictEqual(c.certFilePaths(r), ['cert-new.jpg', 'cert-old.pdf']);
  assert.deepStrictEqual(c.certFilePaths({ file: null }), []);
  assert.deepStrictEqual(c.certFilePaths({ file: 'a.pdf' }), ['a.pdf']);
  const gone = c.certFilesDeleted(r.certFiles, at);
  assert.deepStrictEqual(gone.map((x) => [x.file, x.fileDeletedAt || null]), [[null, at], [null, null], [null, at]]);
  assert.deepStrictEqual([gone[0].by, gone[0].reason], ['Admin A', 'Right certificate on WhatsApp'], 'who, when and why stay');
});

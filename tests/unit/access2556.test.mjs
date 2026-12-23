// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.55.6: the sign-in link never tells anyone a member's cellphone digits and an old link never uses up the new one; an admin's PIN is
// never an easy one and tries are counted; bank account numbers stay out of the activity log, and limited admins read old lines and
// member records without them. With the small in-memory store. All names and numbers are made up.
import test from 'node:test';
import assert from 'node:assert';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import { read } from '../../supabase/functions/api/lib/reads.js';
import { weakPin } from '../../supabase/functions/api/lib/codes.js';
import { accountEnd, maskAccounts } from '../../supabase/functions/api/lib/checks.js';
import { memberLinkSignIn } from '../../supabase/functions/api/lib/signin.js';
import { createLoginLink } from '../../supabase/functions/api/lib/loginlink.js';
import { adminPinLinkSet, pinResetLink, changePin } from '../../supabase/functions/api/lib/adminpin.js';
import { adminRefundPrepare, adminRefundPaid } from '../../supabase/functions/api/lib/refunds.js';

const S = 'societies/demo';
const admin = (n, role = 'full') => ({ name: `Admin ${n}`, email: `${n}@test.local`, role, popia: { version: '1' } });
const tok = (n) => ({ email: `${n}@test.local`, email_verified: true });
const as = (n, data) => ({ auth: { token: tok(n) }, data: { sid: 'demo', ...data } });
let docs;
test.beforeEach(() => {
  docs = {
    [S]: { name: 'Demo' }, [`${S}/stats/roster`]: { list: [] },
    [`${S}/admins/one@test.local`]: admin('one'), [`${S}/admins/two@test.local`]: admin('two'), [`${S}/admins/lim@test.local`]: admin('lim', 'limited'),
    [`${S}/members/BP-0901`]: { bp: 'BP-0901', name: 'Made', surname: 'Up', cell: '0820007391', status: 'active', family: [] },
    [`${S}/members/BP-0902`]: { bp: 'BP-0902', name: 'Left', surname: 'Behind', cell: '0820000002', status: 'left', credit: 150, family: [] },
  };
  env.db = memDb(docs); env.secret = async () => 'unit-test-pepper';
});
const link = (k, last4, newCode, bp = '901') => memberLinkSignIn({ data: { sid: 'demo', bp, k, last4, newCode }, ip: '198.51.100.7' }).then((r) => (r.token ? 'in' : '?'), (e) => e.message);
const EXPIRED = /^This link has expired or did not work/;

test('a code that ends like the cellphone number is refused only with the right link and digits, and does not use up the link', async () => {
  const k = await createLoginLink('demo', 'BP-0901');
  assert.match(await link('abcdefghjkmn', '0000', '127391'), EXPIRED, 'a made-up link: the answer says nothing about the number');
  assert.match(await link('abcdefghjkmn', '0000', '120000'), EXPIRED, 'the same answer for other digits');
  assert.match(await link(k, '0000', '127391'), EXPIRED, 'the right link, wrong digits: nothing either');
  assert.match(await link('abcdefghjkmn', '0000', '123456', '999'), /digits in a row/, 'an easy code: the same answer whether the BP number exists or not');
  assert.match(await link('abcdefghjkmn', '0000', '123456'), /digits in a row/);
  assert.match(await link(k, '7391', '127391'), /end of your cellphone number/, 'the member themselves is told');
  assert.strictEqual(await link(k, '7391', '482913'), 'in', 'and the link still works');
});

test('tapping an old link any number of times never uses up the new one; wrong digits on the new one still do', async () => {
  const old = await createLoginLink('demo', 'BP-0901'), fresh = await createLoginLink('demo', 'BP-0901');
  for (let i = 0; i < 6; i++) assert.match(await link(old, '7391', '482913'), EXPIRED);
  assert.strictEqual(await link(fresh, '7391', '482913'), 'in');
  const k = await createLoginLink('demo', 'BP-0901');
  for (let i = 0; i < 5; i++) assert.match(await link(k, '1111', '482913'), EXPIRED);
  assert.match(await link(k, '7391', '482913'), EXPIRED, 'dead after 5 wrong tries, as before');
});

test('an admin\'s PIN: the same "too easy" rule as a member\'s code, on the link and in Change my PIN, and tries are counted', async () => {
  assert.deepStrictEqual(['12345', '111111', '123456', '87654321', '736205'].map((p) => weakPin(p).split('.')[0]), ['Use 6 to 8 digits', 'That PIN is too easy to guess', 'That PIN is too easy to guess', 'That PIN is too easy to guess', '']);
  const actor = { name: 'Admin one', email: 'one@test.local' };
  const { token } = await pinResetLink('demo', { name: 'Owner', email: 'o@test.local' }, 'one@test.local');
  await assert.rejects(adminPinLinkSet({ data: { sid: 'demo', k: token, pin: '123456' } }), /digits in a row/);
  await adminPinLinkSet({ data: { sid: 'demo', k: token, pin: '736205' } });
  await assert.rejects(changePin('demo', actor, '736205', '111111'), /repeat one digit/);
  for (let i = 0; i < 5; i++) await assert.rejects(changePin('demo', actor, '000000', '851942'), /current PIN is wrong/);
  await assert.rejects(changePin('demo', actor, '736205', '851942'), /Too many wrong PINs/);
  docs[`${S}/private/limits/admins/one@test.local`] = { fails: [] };
  await changePin('demo', actor, '736205', '851942');
  assert.deepStrictEqual(docs[`${S}/private/limits/admins/one@test.local`].fails, []);
});

test('long numbers in a log line are cut to the last 4 digits; dates and request, payment and BP numbers are kept', () => {
  assert.strictEqual(accountEnd('L Madeup, Sample Bank, 62 1234 5678'), 'the account ending 5678');
  assert.strictEqual(accountEnd('cash'), 'the account on file');
  assert.strictEqual(maskAccounts('C-0021 part 1 R2000 to Made Up; bank account changed from Sample Bank 000111222 to Other 62 1234 5678 on 2026-12-10'),
    'C-0021 part 1 R2000 to Made Up; bank account changed from Sample Bank ••••1222 to Other ••••5678 on 2026-12-10');
  for (const s of ['P-0123 2026-12-10 08:12 BP-0901 R75', 'BP-0901 R150', 'L-0004 for C-0021: its turn in line. Due 2026-12-28 07:00', '03/12/2026 BP0104 75.00']) assert.strictEqual(maskAccounts(s), s);
  assert.strictEqual(maskAccounts('P-0123 to acc-1234567890'), 'P-0123 to acc-••••7890');
});

test('a refund of credit: the log has only the end of the account; a limited admin reads neither it nor the old lines in full', async () => {
  await adminRefundPrepare(as('one', { bp: 'BP-0902', account: 'L Behind, Sample Bank, 1234567890' }));
  docs[`${S}/log/old1`] = { action: 'Gave back credit', details: 'BP-0903 R150 to T Test, Sample Bank, 9876543210 (REF1); filled in by Admin one' };
  const get = async (who, path) => (await read(tok(who), { path: `${S}/${path}` })).data;
  assert.strictEqual((await get('one', 'members/BP-0902')).refund.account, 'L Behind, Sample Bank, 1234567890', 'the full admin who pays it sees it');
  const lim = await get('lim', 'members/BP-0902');
  assert.deepStrictEqual([lim.refund.account, lim.refund.amount, lim.name], [undefined, 150, 'Left']);
  assert.strictEqual((await get('lim', 'log/old1')).details, 'BP-0903 R150 to T Test, Sample Bank, ••••3210 (REF1); filled in by Admin one');
  assert.match((await get('one', 'log/old1')).details, /9876543210/, 'nothing stored is changed');
  await adminRefundPaid(as('two', { bp: 'BP-0902', bankRef: 'REF123' }));
  const lines = Object.entries(docs).filter(([p, d]) => p.startsWith(`${S}/log/`) && /credit/.test(d.action) && !p.endsWith('old1')).map(([, d]) => d.details);
  assert.deepStrictEqual(lines, ['BP-0902 R150 to the account ending 7890', 'BP-0902 R150 to the account ending 7890 (REF123); filled in by Admin one']);
  const list = await read(tok('lim'), { parent: `${S}/log` });
  assert.ok(!JSON.stringify(list).includes('9876543210'), 'the list too');
});

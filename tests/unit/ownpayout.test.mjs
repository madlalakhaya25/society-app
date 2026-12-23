// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// An admin never acts on payments to their own family (23 December 2026): not the call to the claimant, the bank letter's details,
// stopping or restarting payments, asking to pay more than the bank has shown, or adding the proof. Filling in, approving, paying and
// finishing were refused already. With the small in-memory store (memdb.mjs). All names, numbers and dates are made up.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { env } from '../../supabase/functions/api/lib/core.js';
import { adminPayoutCall, adminPayoutProof, adminPartsStop, adminBankLetterFacts, adminPayoutBankedAsk, adminPayoutPrepare, adminPayoutWithdraw, adminPayoutApprove, adminPayoutPaid, adminPayoutFinish } from '../../supabase/functions/api/lib/payout.js';
import { memDb } from './memdb.mjs';

const S = 'societies/demo', NO = 'C-0001', ago = (n) => new Date(Date.now() - n * 864e5);
const FILE = { type: 'application/pdf', data: Buffer.from('%PDF-1.4 made up').toString('base64') };
let docs, uploads;
/** Request C-0001 is for BP-0009's family. Admin Z is that member; admins A and B are not. */
function world() {
  const admin = (id, extra = {}) => [`${S}/admins/${id}@t.x`, { email: `${id}@t.x`, name: `Admin ${id.toUpperCase()}`, role: 'full', popia: { version: '2' }, ...extra }];
  docs = { [S]: { name: 'Demo', levy: 75, payout: 15000, popiaVersion: '2', payoutApprovers: ['a', 'b', 'z'].map((x) => ({ email: `${x}@t.x`, name: x })) },
    ...Object.fromEntries([admin('a'), admin('b'), admin('z', { bp: 'BP-0009' })]),
    [`${S}/members/BP-0009`]: { bp: 'BP-0009', name: 'Zola', surname: 'Khoza', status: 'active', family: [], calls: {} },
    [`${S}/calls/L-0001`]: { id: 'L-0001', amount: 75, open: true, openedAt: ago(3), requestNo: NO },
    [`${S}/requests/${NO}`]: { no: NO, bp: 'BP-0009', person: 'Made Up', status: 'approved', callId: 'L-0001', claimant: 'Zola Khoza', claimantCell: '0820000009', bankLetter: { file: 'l.pdf', at: ago(3) },
      parts: [{ n: 1, amount: 3000, bankRef: 'X1', paidAt: ago(1), paidBy: 'Admin A' }],
      payout: { version: 1, amount: 2000, paidTo: 'Zola Khoza', account: 'Sample Bank 1234', accountChange: 'Another account', preparedBy: 'Admin A', preparedByEmail: 'a@t.x', approvals: [] } } };
  uploads = 0; env.db = memDb(docs); env.files = { upload: async () => { uploads += 1; } };
}
const go = (fn, who, data) => fn({ auth: { token: { email: `${who}@t.x`, email_verified: true } }, data: { sid: 'demo', no: NO, ...data } });
const says = async (p) => { try { return `OK ${JSON.stringify(await p)}`; } catch (e) { return e.message; } };
const OWN = /BP-0009 is your own membership/;

test('every step of paying a family is refused for an admin of that family, and nothing changes', async () => {
  world();
  const steps = { call: [adminPayoutCall, { version: 1, answer: 'confirmed', note: 'Sample Bank 1234' }], letter: [adminBankLetterFacts, { holder: 'Zola Khoza', bank: 'Sample Bank', last4: '1234' }],
    proof: [adminPayoutProof, { file: FILE, part: 1 }], stop: [adminPartsStop, { op: 'stop', reason: 'A family dispute' }], restart: [adminPartsStop, { op: 'restart', reason: 'It was settled' }], cancel: [adminPartsStop, { op: 'cancel' }],
    more: [adminPayoutBankedAsk, { reason: 'The money is on its way to the bank' }], fill: [adminPayoutPrepare, { amount: 2000, paidTo: 'Zola Khoza', account: 'Sample Bank 1234' }],
    back: [adminPayoutWithdraw, { version: 1 }], approve: [adminPayoutApprove, { version: 1 }], paid: [adminPayoutPaid, { version: 1, bankRef: 'REF 2' }], finish: [adminPayoutFinish, {}] };
  const before = JSON.stringify(docs[`${S}/requests/${NO}`]);
  for (const [name, [fn, data]] of Object.entries(steps)) assert.match(await says(go(fn, 'z', data)), OWN, name);
  assert.deepStrictEqual([JSON.stringify(docs[`${S}/requests/${NO}`]) === before, uploads], [true, 0]);
});

test('other admins do these steps as before', async () => {
  world();
  assert.match(await says(go(adminPayoutCall, 'b', { version: 1, answer: 'confirmed', note: 'Sample Bank 1234' })), /^OK/);
  assert.match(await says(go(adminBankLetterFacts, 'b', { holder: 'Zola Khoza', bank: 'Sample Bank', last4: '1234' })), /^OK/);
  assert.match(await says(go(adminPartsStop, 'a', { op: 'stop', reason: 'A family dispute' })), /"asked":true/);
  assert.match(await says(go(adminPartsStop, 'b', { op: 'stop' })), /"stopped":true/);
});

test('the page shows an admin their own family\'s payments without the buttons', () => {
  const src = readFileSync(new URL('../../web/admin/payouts.js', import.meta.url), 'utf8');
  assert.match(src, /const ownFamily = \(x\) => !!S\.me\.bp && x\.bp === S\.me\.bp/);
  assert.match(src, /if \(ownFamily\(x\)\) return head \+/);
  assert.match(src, /form && full\(\) && !ownFamily\(x\)/);
  assert.match(src, /p\.proof && p\.proof\.file\) \|\| ownFamily\(x\) \? ''/);
});

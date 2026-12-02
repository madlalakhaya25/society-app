// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Adding the proof to a payment that is waiting for a check (for example recorded from the bank statement with no proof).
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, newSid, adminToken, errOf } from './helpers.mjs';

const SID = newSid('pproof');
const A = client(), L = client();
const tag = SID.slice(-6);
const E = { a: `a-${tag}@test.local`, l: `l-${tag}@test.local` };
const pdf = (s) => ({ type: 'application/pdf', data: Buffer.from('%PDF-1.4 ' + s).toString('base64') });

test.before(async () => {
  await seed({
    [`societies/${SID}`]: { name: 'Proof Test', regFee: 65, levy: 75, maxMembers: 10, popiaVersion: '2026-11' },
    [`societies/${SID}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full' },
    [`societies/${SID}/admins/${E.l}`]: { email: E.l, name: 'Helper', role: 'limited' },
    [`societies/${SID}/payments/P-0001`]: { no: 'P-0001', bp: 'BP-0001', amount: 75, items: ['L-0001'], paidOn: '2026-11-30', method: 'Bank deposit', status: 'to-check', file: '' },
    [`societies/${SID}/payments/P-0002`]: { no: 'P-0002', bp: 'BP-0002', amount: 75, items: ['L-0001'], paidOn: '2026-11-30', method: 'Bank deposit', status: 'to-check', file: '' },
    [`societies/${SID}/payments/P-0003`]: { no: 'P-0003', bp: 'BP-0003', amount: 75, items: ['L-0001'], paidOn: '2026-11-30', method: 'EFT', status: 'confirmed', file: '' },
  });
});

test('a full admin adds the proof to a waiting payment; the same proof twice is caught', async () => {
  for (const [who, e] of [[A, E.a], [L, E.l]]) { who.asAdmin(await adminToken(e)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); }
  assert.match(await errOf(L.call('adminPaymentProof', { sid: SID, no: 'P-0001', file: pdf('one') })), /Only full admins/);
  assert.match(await errOf(A.call('adminPaymentProof', { sid: SID, no: 'P-0003', file: pdf('one') })), /waiting for a check/);
  assert.match(await errOf(A.call('adminPaymentProof', { sid: SID, no: 'P-0009', file: pdf('one') })), /not found/);
  await A.call('adminPaymentProof', { sid: SID, no: 'P-0001', file: pdf('one') });
  const p = await readDoc(`societies/${SID}/payments/P-0001`);
  assert.match(p.file, /payments\/P-0001\/P-0001 BP-0001 proof-/);
  assert.ok(p.fileHash); assert.strictEqual(p.proofAddedBy, 'Admin A');
  assert.match(await errOf(A.call('adminPaymentProof', { sid: SID, no: 'P-0002', file: pdf('one') })), /Possible duplicate: this proof was already used for P-0001/);
  await A.call('adminPaymentProof', { sid: SID, no: 'P-0002', file: pdf('one'), allowDup: true });
  assert.ok((await readDoc(`societies/${SID}/payments/P-0002`)).file);
});

// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// The WhatsApp message to the person who reported a death (2.19.1, To do > Phone the family): the two kinds, the names read from
// the certificate, and nothing that must not be in it (an ID number, an amount, words members should not read).
// Made-up names and data only.
import test from 'node:test';
import assert from 'node:assert';
import { familyWaMsg, certNamesOf } from '../../web/admin/familymsg.js';

// A hold (the robot's read on nameHold) and a request not accepted for the names (certNamesRead / certSurnameRead).
const held = {
  no: 'C-0009', status: 'pending', person: 'Florence Sample', claimant: 'Jabu Nkosi', claimantCell: '0720000001', idNumber: '8001015009087',
  nameHold: { list: 'Florence Sample', certSurname: 'SAMPLE', certNames: 'ZODWA FLORRA', result: 'mismatch' },
};
const rejected = {
  no: 'C-0011', status: 'rejected', person: 'Thandiwe Testkhumalo', claimant: 'Nomsa  Testkhumalo', claimantCell: '0720000002', idNumber: '7502025009081',
  nameHold: null, certSurnameRead: 'TESTKHUMALO', certNamesRead: 'NOMVULA THANDI', nameRejected: { certSurname: 'TESTKHUMALO', certNames: 'NOMVULA THANDI' },
};
// Words members should not read (society-facts), and "fraud" (say "names must match").
const AVOID = /policy holder|premium|claim|payout|\bcover|guarantee|insurance|fraud/i;

test('the certificate names read as on the card: first names, then the surname', () => {
  assert.strictEqual(certNamesOf(held), 'ZODWA FLORRA SAMPLE');
  assert.strictEqual(certNamesOf(rejected), 'NOMVULA THANDI TESTKHUMALO');
  assert.strictEqual(certNamesOf({ status: 'pending', nameHold: {} }), '');
});

test('a name hold: sorry first, both names, the rule, what to send, and what happens next', () => {
  const m = familyWaMsg(held, 'Lerato Admin', 'Busizwe Phuthuma');
  assert.strictEqual(m, 'Good day Jabu. This is Lerato from Busizwe Phuthuma. We are very sorry for the loss of Florence Sample. We received your report (C-0009). '
    + 'Before we can go on, we need to check the names: the death certificate says ZODWA FLORRA SAMPLE, but the family list says Florence Sample. '
    + 'Our members agreed that the surname and at least one first name on the certificate must match the family list. '
    + 'Was a wrong or unclear certificate sent by mistake? If you have the right one, please send a clear photo of it here. '
    + 'We will let you know as soon as it is checked. Thank you.');
});

test('not accepted for the names: sorry first, both names, why, and what they can do', () => {
  const m = familyWaMsg(rejected, 'Lerato Admin', 'Busizwe Phuthuma');
  assert.strictEqual(m, 'Good day Nomsa. This is Lerato from Busizwe Phuthuma. We are very sorry for the loss of Thandiwe Testkhumalo. We checked request C-0011 carefully. '
    + 'The names on the death certificate (NOMVULA THANDI TESTKHUMALO) are not the same as on the family list (Thandiwe Testkhumalo). '
    + 'Our members agreed that the surname and at least one first name must match, so we could not accept this request. '
    + 'If a wrong certificate was sent by mistake, you can report the death again in the app with the right one, or send it to us here. '
    + 'If you have any questions, please reply here.');
});

test('never an ID number, a cellphone number, an amount, or a word members should not read', () => {
  for (const x of [held, rejected]) {
    const m = familyWaMsg(x, 'Lerato Admin');
    assert.ok(!/\d{5,}/.test(m), 'no long numbers (ID, cellphone): ' + m);
    assert.deepStrictEqual(m.match(/\d+/g), [x.no.slice(2)], 'the only number is the request number');
    assert.ok(!/\bR\s?\d/.test(m), 'no amounts');
    assert.ok(!AVOID.test(m), 'no words to avoid: ' + m);
    assert.ok(m.includes('Busizwe Phuthuma'), 'the society by default');
  }
});

test('missing pieces still read well: no reporter or admin name, no certificate names', () => {
  const m = familyWaMsg({ ...held, claimant: '', nameHold: { certSurname: '', certNames: '' } }, '');
  assert.match(m, /^Good day\. This is an admin from Busizwe Phuthuma\./);
  assert.match(m, /the names on the death certificate are not the same as on the family list \(Florence Sample\)\./);
  assert.ok(!/undefined|null|\(\)/.test(m));
  const r = familyWaMsg({ ...rejected, certNamesRead: '', certSurnameRead: '' }, 'Sipho');
  assert.match(r, /The names on the death certificate are not the same as on the family list \(Thandiwe Testkhumalo\)\./);
});

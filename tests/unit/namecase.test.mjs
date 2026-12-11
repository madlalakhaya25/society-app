// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// One way to show names (2.20.2, the owner): names.js nameCase, capitals per word, kept the same in three places (the server, the
// admin site and the member site). Display only: the name check (2.17.0) ignores capitals, and its results must not change when
// the same names are shown in another case. Made-up names only.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { nameCase, certNameCheck, nameWords, personKey, holderFits, listNameParts } from '../../supabase/functions/api/lib/names.js';
import { nameCase as adminNameCase } from '../../web/admin/names.js';
import { nameCase as memberNameCase } from '../../web/member/names.js';

test('nameCase: capitals per word, whatever was typed', () => {
  assert.strictEqual(nameCase('SIPHO DAVID MFEKAYI'), 'Sipho David Mfekayi');
  assert.strictEqual(nameCase('sipho david mfekayi'), 'Sipho David Mfekayi');
  assert.strictEqual(nameCase('sIPHO dAVID mFEKAYI'), 'Sipho David Mfekayi');
  assert.strictEqual(nameCase('Sipho David Mfekayi'), 'Sipho David Mfekayi');
});

test('nameCase: extra spaces go, and nothing becomes "undefined"', () => {
  assert.strictEqual(nameCase('  sipho   DAVID\tmfekayi  '), 'Sipho David Mfekayi');
  assert.strictEqual(nameCase(''), '');
  assert.strictEqual(nameCase('   '), '');
  assert.strictEqual(nameCase(null), '');
  assert.strictEqual(nameCase(undefined), '');
});

test('nameCase: hyphens and apostrophes', () => {
  assert.strictEqual(nameCase('MARY-JANE SMITH'), 'Mary-Jane Smith');
  assert.strictEqual(nameCase('thandi dlamini-zulu'), 'Thandi Dlamini-Zulu');
  assert.strictEqual(nameCase("PATRICK O'NEIL"), "Patrick O'Neil");
  assert.strictEqual(nameCase("o’neil"), "O’Neil"); // a curly apostrophe stays as typed
  assert.strictEqual(nameCase("d'arcy"), "D'Arcy");
  // Only after O' or D': "N'wamitwa" keeps its small letter.
  assert.strictEqual(nameCase("N'WAMITWA BALOYI"), "N'wamitwa Baloyi");
});

test('nameCase: ka, Mc and Mac, and van der', () => {
  assert.strictEqual(nameCase('Mantombi kaZodwa'), 'Mantombi kaZodwa');
  assert.strictEqual(nameCase('MANTOMBI KA-ZODWA'), 'Mantombi ka-Zodwa');
  assert.strictEqual(nameCase('mantombi ka zodwa'), 'Mantombi ka Zodwa');
  // All capitals cannot tell "ka" from a name that starts with Ka.
  assert.strictEqual(nameCase('KAZODWA'), 'Kazodwa');
  assert.strictEqual(nameCase('Ruth McDonald'), 'Ruth McDonald');
  assert.strictEqual(nameCase('ANNE MacGregor'), 'Anne MacGregor');
  // Mc is never guessed: Mcebisi is one name.
  assert.strictEqual(nameCase('MCEBISI NTULI'), 'Mcebisi Ntuli');
  assert.strictEqual(nameCase('mcebisi'), 'Mcebisi');
  assert.strictEqual(nameCase('PIETER VAN DER MERWE'), 'Pieter van der Merwe');
  assert.strictEqual(nameCase('francois du plessis'), 'Francois du Plessis');
  assert.strictEqual(nameCase('ANNA-MARIE LE ROUX'), 'Anna-Marie le Roux');
  // A surname on its own starts with a capital.
  assert.strictEqual(nameCase('van der merwe'), 'Van der Merwe');
  assert.strictEqual(nameCase('DU PLESSIS'), 'Du Plessis');
});

test('nameCase: initials stay initials', () => {
  assert.strictEqual(nameCase('S Mtshazo'), 'S Mtshazo');
  assert.strictEqual(nameCase('s mtshazo'), 'S Mtshazo');
  assert.strictEqual(nameCase('S.M. MTSHAZO'), 'S.M. Mtshazo');
  assert.strictEqual(nameCase('s.m. mtshazo'), 'S.M. Mtshazo');
  assert.strictEqual(nameCase('TG MOKOENA'), 'TG Mokoena');
  assert.strictEqual(nameCase('Dr Sipho Mokoena'), 'Dr Sipho Mokoena'); // a title is not initials
});

test('nameCase: letters with accents, and showing a name twice changes nothing', () => {
  assert.strictEqual(nameCase('ZOË NDLOVU'), 'Zoë Ndlovu');
  for (const n of ['SIPHO DAVID MFEKAYI', "PATRICK O'NEIL", 'Mantombi kaZodwa', 'MANTOMBI KA-ZODWA', 'Ruth McDonald', 'PIETER VAN DER MERWE', 'S.M. MTSHAZO', 'TG MOKOENA', "N'wamitwa Baloyi"]) {
    assert.strictEqual(nameCase(nameCase(n)), nameCase(n), n);
  }
});

test('nameCase is the same on the server, the admin site and the member site', () => {
  const read = (p) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
  const server = read('supabase/functions/api/lib/names.js');
  assert.strictEqual(read('web/admin/names.js'), server, 'copy web/admin/names.js to supabase/functions/api/lib/names.js');
  assert.strictEqual(read('web/member/names.js'), server, 'copy web/admin/names.js to web/member/names.js');
  for (const n of ['SIPHO DAVID MFEKAYI', 'MANTOMBI KA-ZODWA', 'S.M. MTSHAZO']) {
    assert.strictEqual(adminNameCase(n), nameCase(n));
    assert.strictEqual(memberNameCase(n), nameCase(n));
  }
});

// The 2.17.0 name check: the whole surname exactly and one first name the same, capitals never counting. Showing names with
// capitals per word is display only, so every result below is the same for the names as typed and as shown.
const CASES = [
  ['Florence Simelane', { surname: 'SIMELANE', names: 'ZILOILE FLORRA' }],
  ['Thandi Grace Mokoena', { surname: 'MOKOENA', names: 'GRACE NOMSA' }],
  ['THANDI MOKOENA', { surname: 'Mokoena', names: 'Thandiwe' }],
  ['pieter van der merwe', { surname: 'VAN DER MERWE', names: 'PIETER JOHANNES' }],
  ['Pieter van der Merwe', { surname: 'MERWE', names: 'PIETER' }],
  ['Nomsa Dlamini-Zulu', { surname: 'ZULU', names: 'NOMSA' }],
  ['MOKOENA Thandi', { surname: 'MOKOENA', names: 'THANDI' }],
  ['S Mtshazo', { surname: 'MTSHAZO', names: 'SIPHO' }],
  ['Mantombi kaZodwa', { surname: 'KAZODWA', names: 'MANTOMBI' }],
  ["Patrick O'Neil", { surname: 'ONEIL', names: 'PATRICK' }],
  ['Florence Sample', 'ZODWA FLORRA SAMPLE'],
];
const verdict = (c) => ({ fits: c.fits, result: c.result, why: c.why, surname: c.surname, first: c.first });
const marks = (m) => [m.list.map((x) => x.ok), m.cert.map((x) => x.ok)];
const shown = (cert) => (typeof cert === 'string' ? nameCase(cert) : { surname: nameCase(cert.surname), names: nameCase(cert.names) });

test('the name check (2.17.0) gives the same result for the names as typed and as shown', () => {
  for (const [list, cert] of CASES) {
    const before = certNameCheck(list, cert);
    assert.deepStrictEqual(verdict(certNameCheck(nameCase(list), cert)), verdict(before), list);
    assert.deepStrictEqual(verdict(certNameCheck(nameCase(list), shown(cert))), verdict(before), list);
    assert.deepStrictEqual(verdict(certNameCheck(list.toUpperCase(), cert)), verdict(before), list);
    assert.deepStrictEqual(marks(nameWords(nameCase(list), cert)), marks(nameWords(list, cert)), list);
    assert.deepStrictEqual(listNameParts(nameCase(list)).surname.toLowerCase(), listNameParts(list).surname.toLowerCase(), list);
    assert.strictEqual(personKey(nameCase(list)), personKey(list), list);
  }
  // A few known answers, so the check above cannot pass by both sides being wrong.
  assert.strictEqual(certNameCheck('Thandi Grace Mokoena', { surname: 'MOKOENA', names: 'GRACE NOMSA' }).result, 'match');
  assert.strictEqual(certNameCheck('Florence Simelane', { surname: 'SIMELANE', names: 'ZILOILE FLORRA' }).result, 'mismatch');
  assert.strictEqual(certNameCheck('THANDI MOKOENA', { surname: 'Mokoena', names: 'Thandiwe' }).result, 'soft');
});

test('the bank letter holder check gives the same answer for names in any case', () => {
  for (const [holder, people] of [['T G MOKOENA', ['Thandi Grace Mokoena']], ['MRS T MOKOENA', ['thandi mokoena']], ['S DLAMINI', ['Thandi Mokoena']]]) {
    assert.strictEqual(holderFits(nameCase(holder), people.map(nameCase)), holderFits(holder, people), holder);
  }
});

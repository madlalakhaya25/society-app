// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// One person, one entry on a family list (2.19.0). The owner's decision of 10 December 2026: a next of kin is supported the same
// as a dependant, so a person who is the next of kin is not listed again as a dependant.
//   - names.js personKey: the same name and surname, whatever the order, capitals, accents, hyphens or initials.
//   - twice.js: refusing a person already on the list or waiting; the pairs listed twice; when a merge is refused; what a merge
//     keeps (the next of kin's id, cellphone and the earlier date added) and that support never starts later.
//   - the member page's words for a relation and for "Next of kin" are translated (2.125.0: each on its own, no longer joined in one label).
// Made-up names and data only.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { personKey } from '../../supabase/functions/api/lib/names.js';
import { sameOnList, firstTwice, refuseMember, adminTwiceText, listedTwice, mergeBlock, applyMerge } from '../../supabase/functions/api/lib/twice.js';
import * as rules from '../../supabase/functions/api/lib/rules.js';
import { addedShortlyBefore, renamedShortlyBefore, listedElsewhere } from '../../supabase/functions/api/lib/checks.js';

const D = (s) => new Date(s + 'T10:00:00+02:00');
const nok = (extra = {}) => ({ id: 'k1', name: 'Zanele Testmoyo', role: 'next-of-kin', relationship: 'Child', cell: '0821110000', addedAt: D('2026-11-20'), keyedBy: 'Member', ...extra });
const dep = (extra = {}) => ({ id: 'd2', name: 'Zanele Testmoyo', role: 'dependent', relationship: 'Child', addedAt: D('2026-11-25'), ...extra });
const other = { id: 'o3', name: 'Sipho Testmoyo', role: 'dependent', relationship: 'Sibling', addedAt: D('2026-11-20') };
const member = (family) => ({ bp: 'BP-0901', name: 'Main', surname: 'Testmoyo', status: 'active', family });
const errOf = (fn) => { try { fn(); return 'no error'; } catch (e) { return e.message; } };

test('personKey: the same name and surname in any order, without capitals, accents, apostrophes, hyphens or initials', () => {
  const k = personKey('Zanele Testmoyo');
  for (const n of ['TESTMOYO Zanele', '  zanele   testmoyo ', 'Zanele-Testmoyo', 'Zanele T Testmoyo', 'Zanéle Testmoyo']) assert.strictEqual(personKey(n), k, n);
  assert.strictEqual(personKey("Thabo O'Neill"), personKey('Thabo ONeill'));
  assert.notStrictEqual(personKey('Zanele Grace Testmoyo'), k, 'another first name is another name');
  assert.notStrictEqual(personKey('Zanele Testmoya'), k, 'no typing slip: only the same name is refused');
  assert.strictEqual(personKey('Zanele'), '', 'a name and a surname are needed');
  assert.strictEqual(personKey('Z Testmoyo'), '');
});

test('checks.listedElsewhere uses the same key (names in another order on another list)', () => {
  const others = [{ bp: 'BP-0902', name: 'X', surname: 'Y', status: 'active', family: [{ name: 'TESTMOYO Zanele' }] }];
  assert.deepStrictEqual(listedElsewhere('Zanele Testmoyo', 'BP-0901', others), ["Same name on BP-0902's family list: maybe one person on two memberships"]);
});

test('sameOnList: a living person on the list, else one waiting for approval; not the person whose name is being fixed', () => {
  const fam = [nok(), other, { id: 'x9', name: 'Lindiwe Testmoyo', role: 'dependent', deceasedAt: '2026-10-01' }];
  assert.deepStrictEqual(sameOnList('zanele TESTMOYO', fam), { where: 'list', name: 'Zanele Testmoyo', role: 'next-of-kin', id: 'k1' });
  assert.strictEqual(sameOnList('Lindiwe Testmoyo', fam), null, 'a person who passed away is not compared');
  assert.strictEqual(sameOnList('Zanele Testmoyo', fam, [], 'k1'), null);
  const waiting = [{ id: 'A1', kind: 'add', person: { name: 'Thandi Testmoyo', role: 'dependent' } }, { id: 'A2', kind: 'fix', person: { name: 'Nomsa Testmoyo' } }];
  assert.deepStrictEqual(sameOnList('Thandi Testmoyo', fam, waiting), { where: 'waiting', name: 'Thandi Testmoyo', role: 'dependent', id: 'A1' });
  assert.strictEqual(sameOnList('Nomsa Testmoyo', fam, waiting), null, 'only people waiting to be added');
  assert.strictEqual(sameOnList('Zanele', fam), null);
});

test('firstTwice: the first person already listed, waiting, or twice on the same form', () => {
  assert.deepStrictEqual(firstTwice(['Ayanda Testmoyo', 'Zanele Testmoyo'], [nok()]), { name: 'Zanele Testmoyo', found: { where: 'list', name: 'Zanele Testmoyo', role: 'next-of-kin', id: 'k1' } });
  assert.deepStrictEqual(firstTwice(['Ayanda Testmoyo', 'TESTMOYO Ayanda'], [nok()]), { name: 'TESTMOYO Ayanda', found: { where: 'form' } });
  assert.strictEqual(firstTwice(['Ayanda Testmoyo', 'Lerato Testmoyo'], [nok(), other]), null);
});

test('refuseMember: kind words; the next of kin is supported too', () => {
  assert.strictEqual(errOf(() => refuseMember('Zanele Testmoyo', { where: 'list', role: 'next-of-kin' })),
    'Zanele Testmoyo is already on your family list. Your next of kin is supported too, so there is no need to add them again.');
  assert.strictEqual(errOf(() => refuseMember('Sipho Testmoyo', { where: 'list', role: 'dependent' })), 'Sipho Testmoyo is already on your family list, so there is no need to add them again.');
  assert.strictEqual(errOf(() => refuseMember('Thandi Testmoyo', { where: 'waiting' })), 'Thandi Testmoyo is already waiting for approval, so there is no need to add them again.');
  assert.strictEqual(errOf(() => refuseMember('Ayanda Testmoyo', { where: 'form' })), 'Ayanda Testmoyo is on this form twice. Please add each person once.');
  assert.match(adminTwiceText('zanele testmoyo', 'BP-0901', { where: 'list', role: 'next-of-kin', name: 'Zanele Testmoyo' }), /^Zanele Testmoyo is already on BP-0901's family list as the next of kin\. The next of kin is covered too/);
  assert.strictEqual(adminTwiceText('Sipho Testmoyo', 'BP-0901', { where: 'list', role: 'dependent', name: 'Sipho Testmoyo' }), "Sipho Testmoyo is already on BP-0901's family list. One entry per person.");
});

test('listedTwice: the next of kin again as a dependant on one list, with whether the relationships agree', () => {
  const t = listedTwice(member([nok(), other, dep({ relationship: 'Niece or nephew' })]));
  assert.strictEqual(t.length, 1);
  assert.deepStrictEqual([t[0].nok.id, t[0].dep.id, t[0].sameRel, t[0].dep.relationship, t[0].nok.addedAt], ['k1', 'd2', false, 'Niece or nephew', D('2026-11-20').getTime()]);
  assert.match(t[0].key, /^BP-\d{4}:[\w-]+~BP-\d{4}:[\w-]+$/, 'the key "Not the same person" saves');
  assert.strictEqual(listedTwice(member([nok(), dep({ relationship: ' child ' })]))[0].sameRel, true, 'capitals and spaces do not count');
  assert.deepStrictEqual(listedTwice(member([nok(), other])), []);
  assert.deepStrictEqual(listedTwice(member([dep(), dep({ id: 'd3' })])), [], 'two dependants are the other list (People listed twice)');
  assert.deepStrictEqual(listedTwice(member([nok(), dep({ deceasedAt: '2026-12-01' })])), [], 'a person who passed away is left out');
});

test('mergeBlock: refused when either entry has a support request, died, had a request not accepted for the names, or the names differ', () => {
  assert.strictEqual(mergeBlock(member([nok(), dep()]), 'k1', 'd2'), '');
  assert.match(mergeBlock(member([nok({ requestNo: 'C-0901' }), dep()]), 'k1', 'd2'), /\(next of kin\) has a support request \(C-0901\)/);
  assert.match(mergeBlock(member([nok(), dep({ requestNo: 'C-0902' })]), 'k1', 'd2'), /\(dependant\) has a support request \(C-0902\)/);
  assert.match(mergeBlock(member([nok(), dep({ deceasedAt: '2026-12-01' })]), 'k1', 'd2'), /\(dependant\) has passed away/);
  assert.match(mergeBlock(member([nok({ deceasedAt: '2026-12-01' }), dep()]), 'k1', 'd2'), /\(next of kin\) has passed away/);
  assert.match(mergeBlock(member([nok(), dep({ nameRejectedNo: 'C-0903' })]), 'k1', 'd2'), /names did not match \(C-0903\)/);
  assert.match(mergeBlock(member([nok(), dep({ name: 'Zanele Grace Testmoyo' })]), 'k1', 'd2'), /The two names no longer match/);
  assert.match(mergeBlock(member([nok({ role: 'dependent' }), dep()]), 'k1', 'd2'), /no longer the next of kin/);
  assert.match(mergeBlock(member([nok()]), 'k1', 'd2'), /no longer on the family list/);
  assert.match(mergeBlock(member([nok(), dep()]), 'k1', 'k1'), /no longer on the family list/);
  assert.match(mergeBlock(member([nok(), dep({ addedAt: null })]), 'k1', 'd2'), /Only one of the two entries has the date it was added/);
  assert.strictEqual(mergeBlock(member([nok({ addedAt: null }), dep({ addedAt: null })]), 'k1', 'd2'), '', 'no date on either: nothing changes');
});

test('applyMerge: the next of kin stays (id, cellphone, name); the dependant entry is removed and kept with the reason', () => {
  const m = member([nok(), other, dep()]);
  const r = applyMerge(m, 'k1', 'd2', { by: 'Admin A and Admin B', at: D('2026-12-10') });
  assert.deepStrictEqual(m.family.map((p) => p.id), ['k1', 'o3'], 'List after: one fewer');
  const k = m.family[0];
  assert.deepStrictEqual([k.id, k.cell, k.name, k.role, k.relationship, k.keyedBy], ['k1', '0821110000', 'Zanele Testmoyo', 'next-of-kin', 'Child', 'Member']);
  assert.deepStrictEqual(k.addedAt, D('2026-11-20'), 'the next of kin was on the list first: its date stays');
  assert.strictEqual('addedAtWas' in k, false);
  assert.strictEqual(r.earlier, false);
  assert.deepStrictEqual(m.removed.map((p) => [p.id, p.removedBy, p.reason]), [['d2', 'Admin A and Admin B', 'Merged a person listed twice: kept as the next of kin (k1)']]);
  assert.deepStrictEqual(k.merged.map((x) => [x.id, x.by]), [['d2', 'Admin A and Admin B']]);
});

test('applyMerge: when the dependant entry is older, its date is kept, so support never starts later', () => {
  const dod = '2026-11-15'; // between the two dates: after the dependant entry, before the next of kin entry
  const review = (person) => rules.requestReview({ member: { status: 'active' }, person, dod, claimantCell: '', society: {}, now: D('2026-11-16').getTime() });
  const before = nok({ addedAt: D('2026-11-20') });
  assert.match(review(before).stop.join(), /Date of death is on or before the day this person was listed/, 'the next of kin entry alone would stop it');
  const m = member([before, dep({ addedAt: D('2026-10-01') })]);
  const r = applyMerge(m, 'k1', 'd2', { by: 'Admin A and Admin B' });
  const k = m.family[0];
  assert.strictEqual(r.earlier, true);
  assert.deepStrictEqual([k.addedAt, k.addedAtWas], [D('2026-10-01'), D('2026-11-20')]);
  assert.deepStrictEqual(review(k).stop, [], 'after the merge the earlier date counts, as it did on the dependant entry');
  assert.match(review(k).ok.join(), /On the family list since 2026-10-01/);
  assert.strictEqual(addedShortlyBefore(k.addedAt, '2027-01-05'), '', 'more than 90 days after the earlier date: no ✗');
});

test('applyMerge: the latest name change of either entry is kept, and the chosen relationship', () => {
  const m = member([nok(), dep({ relationship: 'Niece or nephew', fixedAt: D('2026-12-01'), previousName: 'Zanele Testmoya', fixedBy: 'Admin C' })]);
  applyMerge(m, 'k1', 'd2', { by: 'A and B', relationship: 'Niece or nephew' });
  const k = m.family[0];
  assert.deepStrictEqual([k.relationship, k.previousName, k.fixedBy, k.merged[0].relationshipWas], ['Niece or nephew', 'Zanele Testmoya', 'Admin C', 'Child']);
  assert.match(renamedShortlyBefore(k, '2026-12-05'), /Name changed on the family list 4 days before the death \(was Zanele Testmoya\)/, 'the ✗ is not lost');
});

test('the member page: "Next of kin", "Supported" and every relation on the list are translated, each on its own', async () => {
  globalThis.document = { documentElement: {} };
  const i18n = await import('../../web/member/i18n.js');
  for (const code of ['zu', 'xh', 'st', 'tn']) {
    await i18n.setLang(code, { remember: false });
    const d = (await import(`../../web/member/lang/${code}.js`)).default;
    const app = readFileSync(new URL('../../web/member/app.js', import.meta.url), 'utf8'), list = (n) => JSON.parse(app.match(new RegExp(`const ${n} = (\\[[^\\]]*\\]);`))[1].replace(/'/g, '"'));
    for (const w of ['Next of kin', 'Supported', 'Main member', 'Dependant', ...list('RELS'), ...list('OLD_RELS')]) { assert.ok(d[w], `${code}: ${w}`); assert.strictEqual(i18n.lookup(w), d[w]); }
  }
  delete globalThis.document;
});

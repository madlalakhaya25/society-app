// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.125.0, My Family as beaded circles: the groups, the short names, the initials and what a circle may say. Invented names only.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { GROUPS, groupOf, familyGroups, withSpouse, initials, shortNames, personSays } from '../../web/member/familymap.js';
import { sentences } from '../../web/member/status.js';

const app = readFileSync(new URL('../../web/member/app.js', import.meta.url), 'utf8'), css = readFileSync(new URL('../../web/member/style.css', import.meta.url), 'utf8');
const list = (n) => JSON.parse(app.match(new RegExp(`const ${n} = (\\[[^\\]]*\\]);`))[1].replace(/'/g, '"'));

test('every relation of the form, and the words of older lists, has its group; how it is typed does not matter', () => {
  const want = { Spouse: 'you', Son: 'children', Daughter: 'children', Mother: 'parents', Father: 'parents', Brother: 'siblings', Sister: 'siblings', Grandchild: 'grandchildren', Grandmother: 'grandparents', Grandfather: 'grandparents',
    'Mother-in-law': 'parents', 'Father-in-law': 'parents', Other: 'other', Child: 'children', Parent: 'parents', Husband: 'you', Wife: 'you', Sibling: 'siblings' };
  for (const [w, g] of Object.entries(want)) for (const x of [w, w.toUpperCase(), ` ${w.toLowerCase()} `, w.replace(/-/g, ' ')]) assert.strictEqual(groupOf(x), g, x);
  assert.deepStrictEqual(list('RELS').concat(list('OLD_RELS')).filter((w) => groupOf(w) === 'other'), ['Aunt', 'Uncle', 'Niece', 'Nephew', 'Cousin', 'Other'], 'Other Family holds only these words of the form');
});

test('nothing is guessed, and nobody drops off the page', () => {
  for (const w of ['', null, undefined, 'Aunt', 'Cousin', 'Son-in-law', 'Niece or nephew', 'constructor', '__proto__', 'Family friend', 7]) assert.strictEqual(groupOf(w), 'other', String(w));
  const people = [{ id: 'main', name: 'A B' }, ...['Spouse', 'Aunt', '', undefined, 'SON', 'Neighbour', 'Mother', 'Grandchild', 'Sibling', 'Grandfather'].map((relationship, i) => ({ id: i % 2 ? `p${i}` : undefined, name: `N${i} X`, relationship, deceasedAt: i === 4 ? '2026-01-01' : null }))];
  const groups = familyGroups(people), all = groups.flatMap((g) => g.people);
  assert.strictEqual(all.length, people.length); for (const p of people) assert.strictEqual(all.filter((x) => x === p).length, 1);
  assert.ok(groups.every((g) => g.people.length), 'an empty group is not shown');
  assert.deepStrictEqual(groups.map((g) => g.group), GROUPS.filter((g) => groups.some((x) => x.group === g)), 'in the set order');
  assert.deepStrictEqual(familyGroups([people[0]]).map((g) => [g.group, g.people.length]), [['you', 1]]);
});

test('the main member first, those who passed away last, else the order of the list; a husband or wife is named only when there is one', () => {
  const main = { id: 'main', deceasedAt: '2026-01-01' }, a = { id: 'a', relationship: 'Son', deceasedAt: '2026-02-02' }, b = { id: 'b', relationship: 'Daughter' }, c = { id: 'c', relationship: 'Child' }, w = { id: 'w', relationship: 'Wife' };
  const g = familyGroups([main, a, b, c, w]);
  assert.deepStrictEqual(g.map((x) => x.people.map((p) => p.id)), [['main', 'w'], ['b', 'c', 'a']]);
  assert.strictEqual(withSpouse(g[0].people), true); assert.strictEqual(withSpouse([main]), false);
});

test('initials and short names: one name, double names, the same first name, capitals, spaces', () => {
  assert.deepStrictEqual(['Sipho Dlamini', 'NOMSA GRACE SAMPLE', 'Zandile', '', null, '  thabo   example ', 'Élodie Example'].map(initials), ['SD', 'NS', 'Z', '', '', 'TE', 'ÉE']);
  const n = (...names) => shortNames(names.map((name) => ({ name })));
  assert.deepStrictEqual(n('Sipho Dlamini', 'Nomsa Dlamini'), ['Sipho', 'Nomsa']);
  assert.deepStrictEqual(n('Nomsa Dlamini', 'NOMSA SITHOLE', 'Lwazi Dlamini'), ['Nomsa D.', 'Nomsa S.', 'Lwazi']);
  assert.deepStrictEqual(n('Nomsa Grace Dlamini', 'Nomsa Joyce Dlamini'), ['Nomsa Grace D.', 'Nomsa Joyce D.']);
  assert.deepStrictEqual(n('Zandile', 'Zandile Example', ''), ['Zandile', 'Zandile E.', '']);
  assert.ok(n('Thembi Longsurname', 'Thembi Othername').every((x) => !/ongsurname|thername/.test(x)), 'never a whole surname');
});

test('a circle says "on" only for somebody who is supported today', () => {
  const p = { id: 'a' }, ok = { off: false, from: '' };
  assert.deepStrictEqual(personSays(p, ok, ''), { say: 'on', from: '' });
  assert.deepStrictEqual(personSays(p, ok, '2027-01-02'), { say: 'wait', from: '2027-01-02' });
  assert.deepStrictEqual(personSays(p, { off: false, from: '2027-01-05' }, '2027-01-02'), { say: 'wait', from: '2027-01-05' }, 'the later day of the two');
  assert.deepStrictEqual(personSays(p, { off: false, from: '2027-01-05' }, '2027-02-02'), { say: 'wait', from: '2027-02-02' });
  assert.deepStrictEqual(personSays(p, { off: true, from: '' }, '2027-01-02'), { say: 'off', from: '2027-01-02' });
  assert.strictEqual(personSays({ ...p, requestNo: 'C-9001' }, ok, '').say, 'asked');
  assert.strictEqual(personSays({ ...p, requestNo: 'C-9001', deceasedAt: '2026-12-01' }, ok, '').say, 'died');
});

test('the page: every name is escaped, a sign beside the colour, words for who cannot see it, and green only for "on"', () => {
  const cut = (name) => { const s = app.slice(app.indexOf(`function ${name}(`)); return s.slice(0, s.indexOf('\n}\n')); };
  const circle = cut('famCircle'), sheet = cut('oneHtml');
  for (const x of ['esc(x.key)', 'esc(initials(p.name))', "esc(name || t('Dependant'))", 'esc(role)', 'esc(line)', 'esc(sr)']) assert.ok(circle.includes(x), x);
  assert.ok(sheet.includes("esc(mask(p.name) || t('Dependant'))")); assert.ok(!/\$\{p\.(name|relationship)|\$\{name\}/.test(circle + sheet));
  assert.match(circle, /wait: \['wait', icon\('clock'\)/); assert.match(circle, /off: \['off', x\.known \? MINUS : ''/); assert.match(circle, /on: \['on', '', '', t\('Supported'\)\]/);
  assert.deepStrictEqual([...css.matchAll(/^\.fp[^{\n]*\{[^}]*var\(--ok\)[^}]*\}/gm)].map((m) => m[0].slice(0, 6)), ['.fp.on']);
  // The two pages say the same: the same facts, and off for everything Home does not call supported.
  assert.match(cut('homeCard'), /= standing\(s\);/); assert.match(cut('famHouse'), /= standing\(s\)/);
  for (const k of ['hold: line', 'paused,', 'fee: ()', 'late: ()', 'list: ()']) assert.ok(cut('famHouse').includes(k), k);
});

test('the parts of longer sentences used on the two pages are there in every language', async () => {
  for (const code of ['zu', 'xh', 'st', 'tn']) {
    const d = (await import(`../../web/member/lang/${code}.js`)).default;
    for (const s of ['{n} of 14 people on your list. {left} places left.', '{n} of 14 people on your list. 1 place left.']) { const x = sentences(d[s]); assert.strictEqual(x.length, 2, `${code}: ${s}`); assert.ok(!x[1].includes('14') && !x[1].includes('{n}'), `${code}: ${x[1]}`); }
    assert.ok(d['Your list is full: 14 people.'].split(':')[0].length > 5 && d['Your list is full: 14 people.'].includes(':'), code);
    for (const s of ['Members start paying about {date}. An admin will phone you when the money is sent.', 'Members pay by {date}. An admin will phone you when the money is sent.']) { const x = sentences(d[s]); assert.ok(x.length === 2 && x[0].includes('{date}'), `${code}: ${s}`); }
    for (const s of ['R{amount} has been sent to you so far.', 'The family received R{amount} on {date}.', 'The family has been paid.']) assert.strictEqual(sentences(d[s]).length, 1, `${code}: ${s}`);
    assert.strictEqual(sentences(d['On hold. An admin will contact you.']).length, 2, code); assert.strictEqual(sentences(d['Not approved. An admin will contact you to explain.']).length, 2, code);
  }
});

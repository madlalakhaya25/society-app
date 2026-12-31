// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.125.0, My Family as beaded circles: the groups, the short names, the initials and what a circle may say. Invented names only.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { GROUPS, groupOf, familyGroups, withSpouse, initials, shortNames, personSays, toldNo } from '../../web/member/familymap.js';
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

test('a person reported dead whose request was not approved is never called supported, nor passed away, and has no date', () => {
  const houses = [{ known: true, off: false, from: '' }, { known: true, off: false, from: '2027-01-05' }, { known: true, off: true, from: '' }, { known: false, off: true, from: '' }];
  for (const p of [{ id: 'a', rejectedNo: 'C-9001' }, { id: 'a', nameRejectedNo: 'C-9001' }, { id: 'main', nameRejectedNo: 'C-9001' }]) for (const h of houses) for (const from of ['', '2027-02-02']) assert.deepStrictEqual(personSays(p, h, from), { say: 'told', from: '' });
  assert.strictEqual(personSays({ nameRejectedNo: 'C-9001', requestNo: 'C-9002' }, houses[0], '').say, 'asked', 'reported again');
  assert.strictEqual(personSays({ nameRejectedNo: 'C-9001', deceasedAt: '2026-12-01' }, houses[0], '').say, 'died');
  assert.deepStrictEqual([{}, { rejectedNo: 'C-9999', nameRejectedNo: 'C-10000' }, { rejectedNo: 'C-9003' }].map(toldNo), ['', 'C-10000', 'C-9003'], 'the last one');
  // The main member's own marks reach the circle, the circle and the sheet say Not approved, and only "on" is green (the next test).
  assert.match(app, /id: 'main', .*rejectedNo: ME\.mainRejectedNo, nameRejectedNo: ME\.mainNameRejectedNo \}/);
  assert.match(app, /told: \['told', icon\('file'\), req\(\), notApproved\(\)\]/); assert.match(app, /told: \(\) => box\('off', icon\('file'\), b\(req\) \+ line\(notApproved\(\)\)\)/);
});

test('My Family never uses the sentences about a death that cannot be supported for somebody who is alive', () => {
  for (const name of ['famCircle', 'oneHtml', 'paintFamily', 'famHouse', 'famHead', 'waitTag']) { const s = app.slice(app.indexOf(`function ${name}(`)); assert.doesNotMatch(s.slice(0, s.indexOf('\n}\n')).replace(/\/\/.*$/gm, ''), /waitWhy/, name); }
  assert.match(app, /waitTag\(p, new Set\(\)\)\) \+ line\(t\('A death before that date cannot be supported\.'\)\)/);
});

test('signing in straight to My Family reads the account once, then draws; a failed read says so and can be tried again', async () => {
  const src = (name) => { const s = app.slice(app.indexOf(name)); return s.slice(0, s.indexOf('\n}\n') + 3); };
  assert.match(app, /^function renderFamily\(\) \{ famAcct\(\); paintFamily\(\);/m);
  const make = new Function('loadAcct', 'home', `let ACCT = null; const myAcct = () => ACCT; let ME = { bp: 'BP-1' }, HOME_RUN = null, FAM_RUN = 0, FAM_ERR = null, hidden = false; const said = [];
    const document = { activeElement: null }, $ = () => ({ classList: { contains: () => hidden } }), paintFamily = () => said.push(ACCT ? 'drawn' : FAM_ERR ? 'failed' : 'loading');
    const read = async () => { await loadAcct(); ACCT = {}; };
    ${src('async function famAcct()').replace('await loadAcct()', 'await read()')}
    if (home) HOME_RUN = home().then((ok) => { if (ok) ACCT = {}; });
    return { famAcct, said, leave: () => { hidden = true; }, out: () => { ME = null; } };`);
  let reads = 0; const ok = async () => { reads++; }, bad = async () => { reads++; throw new Error('no signal'); };
  let x = make(ok); await x.famAcct(); assert.deepStrictEqual([reads, x.said], [1, ['drawn']]); await x.famAcct(); assert.strictEqual(reads, 1, 'here already: not read again');
  reads = 0; x = make(ok, async () => true); await x.famAcct(); assert.deepStrictEqual([reads, x.said], [0, ['drawn']], 'Home is reading it: waited for');
  reads = 0; x = make(ok, async () => false); await x.famAcct(); assert.deepStrictEqual([reads, x.said], [1, ['drawn']], 'Home could not: read here');
  x = make(bad); await x.famAcct(); assert.deepStrictEqual(x.said, ['failed']);
  x = make(ok); let run = x.famAcct(); x.leave(); await run; assert.deepStrictEqual(x.said, [], 'the page was left');
  x = make(ok); run = x.famAcct(); x.out(); await run; assert.deepStrictEqual(x.said, [], 'signed out meanwhile');
  // Until then nobody is called supported or not, and only their own wait is said.
  const load = { known: false, off: true, from: '' };
  assert.deepStrictEqual(personSays({ id: 'a' }, load, ''), { say: 'load', from: '' }); assert.deepStrictEqual(personSays({ id: 'a' }, load, '2027-01-02'), { say: 'load', from: '2027-01-02' });
  assert.match(app, /FAM_ERR \? ` <button class="link inl" type="button">\$\{esc\(t\(failKind\(FAM_ERR\) === 'out' \? 'Sign in' : 'Try Again'\)\)\}<\/button>`/);
});

test('after the next of kin took over, one group with a heading that is true for the new main member', () => {
  const people = [{ id: 'main' }, { id: 'a', relationship: 'Son', deceasedAt: '2026-02-02' }, { id: 'b', relationship: 'Wife' }, { id: 'c', relationship: 'Mother' }, { id: 'd' }], g = familyGroups(people, true);
  assert.deepStrictEqual(g.map((x) => [x.group, x.people.map((p) => p.id)]), [['all', ['main', 'b', 'c', 'd', 'a']]]);
  assert.match(app, /familyGroups\(people, !!ME\.mainSince\)/); assert.match(app, /if \(group === 'all'\) return t\('Family List'\);/);
});

test('a closed sheet is never on the page, also on a phone that does not know <dialog>', () => {
  assert.match(css, /^\.onesheet:not\(\[open\]\)\{display:none\}/m); assert.doesNotMatch(css, /^\.onesheet\{[^}]*display:/m);
});

test('the page: every name is escaped, a sign beside the colour, words for who cannot see it, and green only for "on"', () => {
  const cut = (name) => { const s = app.slice(app.indexOf(`function ${name}(`)); return s.slice(0, s.indexOf('\n}\n')); };
  const circle = cut('famCircle'), sheet = cut('oneHtml');
  for (const x of ['esc(x.key)', 'esc(initials(p.name))', "esc(name || t('Dependant'))", 'esc(role)', 'esc(line)', 'esc(sr)']) assert.ok(circle.includes(x), x);
  assert.ok(sheet.includes("esc(mask(p.name) || t('Dependant'))")); assert.ok(!/\$\{p\.(name|relationship)|\$\{name\}/.test(circle + sheet));
  assert.match(circle, /wait: \['wait', icon\('clock'\)/); assert.match(circle, /off: \['off', MINUS, '', x\.held \? t\('On hold'\) : t\('Not supported now'\)\]/); assert.match(circle, /on: \['on', '', '', t\('Supported'\)\]/);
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

test('the short months of each language are twelve different words, and none is another month in English', async () => {
  const M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  for (const code of ['zu', 'xh', 'st', 'tn']) {
    const d = (await import(`../../web/member/lang/${code}.js`)).default, w = M.map((m) => d[m]);
    assert.strictEqual(new Set(w).size, 12, code); w.forEach((x, i) => assert.ok(!M.includes(x) || M.indexOf(x) === i, `${code}: ${M[i]} is "${x}"`));
    w.forEach((x, i) => w.forEach((y, j) => assert.ok(i === j || !y.startsWith(x), `${code}: "${x}" is also the start of "${y}"`)));
  }
});

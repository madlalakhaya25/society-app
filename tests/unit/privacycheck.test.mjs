// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.105.0: no member's details in the repo (tools/privacycheck.mjs). Every number and address here is made up.
import test from 'node:test';
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { checkText, checkRepo, readAllow } from '../../tools/privacycheck.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url)).replace(/\/$/, '');
const kinds = (text, file = 'docs/a.md', allow = []) => checkText(file, text, allow).map((h) => h.kind);

test('a cellphone number is found however it is written', () => {
  for (const n of ['0731112223', '073 111 2223', '073-111-2223', '0731 112 223', '27731112223', '+27 73 111 2223', 'cell:0611112223.']) assert.deepStrictEqual(kinds(`call ${n} now`), ['cellphone'], n);
  for (const n of ['0111112223', '1731112223', '07311122', '073111222399', 'R1,073.11', 'a0731112223', '2026-12-27']) assert.deepStrictEqual(kinds(`call ${n} now`), [], n);
});

test('an ID number is found; a time inside a record name is not one', () => {
  assert.deepStrictEqual(kinds('ID 8001015009087'), ['id']);
  assert.deepStrictEqual(kinds('ID 800101 5009 087'), ['id']);
  assert.deepStrictEqual(kinds('crd-BP-0042-1701590400000'), []);
});

test('an address of a person is found; the example names and the commit address are not', () => {
  assert.deepStrictEqual(kinds('write to thandi.m@somewhere.co.za'), ['email']);
  assert.deepStrictEqual(kinds('a@example.com b@test.local 1+x@users.noreply.github.com robot@p.iam.gserviceaccount.com npm i pkg@1.2.3'), []);
  assert.deepStrictEqual(kinds('a@example.com and thandi@somewhere.co.za'), ['email'], 'one of nobody does not hide the other');
});

test('a member number beside money, a hold or a debt is found; a number alone is not', () => {
  for (const l of ['BP-0911 R75', 'BP-0911 is on hold', 'BP-0911 owes L-0001', 'R 150 from BP-0911', 'BP-0911 paid twice']) assert.deepStrictEqual(kinds(l), ['money'], l);
  for (const l of ['BP-0911 is a BP number', 'R75 for L-0001', 'BP-… owes R75']) assert.deepStrictEqual(kinds(l), [], l);
});

test('the handoff holds no payment, proposal or member number at all', () => {
  assert.deepStrictEqual(kinds('undo P-0911', 'docs/handoff/HANDOFF.md'), ['record']);
  assert.deepStrictEqual(kinds('Q-0911 waits', 'docs/handoff/HANDOFF.md'), ['record']);
  assert.deepStrictEqual(kinds('undo P-0911'), [], 'elsewhere a payment number alone says nothing about a person');
});

test('the allow-list takes out only its own words: the rest of the line is still read', () => {
  const allow = readAllow('# why\n* | 073 111 2223 | example\ndocs/a.md | BP-0042 | example member\ndocs/a.md | emails 1 | a paper to sign');
  assert.deepStrictEqual(kinds('073 111 2223', 'docs/b.md', allow), []);
  assert.deepStrictEqual(kinds('073 111 2223 or 073 111 2224', 'docs/b.md', allow), ['cellphone']);
  assert.deepStrictEqual(kinds('BP-0042 R75', 'docs/a.md', allow), []);
  assert.deepStrictEqual(kinds('BP-0042 R75, BP-0911 R75', 'docs/a.md', allow), ['money']);
  assert.deepStrictEqual(kinds('BP-0042 R75', 'docs/b.md', allow), ['money'], 'one file only');
  assert.deepStrictEqual(kinds('a@x.co.za\nb@x.co.za', 'docs/a.md', allow), ['email'], 'one line, not two');
  assert.throws(() => readAllow('docs/a.md | BP-0042'), /why/);
});

test('it reads what git keeps, not tests, vendored libraries or pictures, and never prints what it found', () => {
  const dir = mkdtempSync(`${tmpdir()}/privacy-`);
  const put = (f, text) => { mkdirSync(`${dir}/${f}`.replace(/\/[^/]+$/, ''), { recursive: true }); writeFileSync(`${dir}/${f}`, text); };
  put('tools/privacy-allow.txt', '# none\n');
  put('docs/a paper.md', 'one\ncall 073 111 2223\n');
  put('tests/a.mjs', '0731112223');
  put('web/admin/vendor/x.js', '0731112223');
  put('web/a.png', Buffer.from('\0 0731112223'));
  const git = (...a) => execFileSync('git', a, { cwd: dir });
  git('init', '-q'); git('add', '-A');
  put('notes.txt', '0731112223'); // not in git: not this check's business
  assert.deepStrictEqual(checkRepo(dir), [{ file: 'docs/a paper.md', line: 2, kind: 'cellphone' }]);
});

test('this repo is clean, and CI runs the check', () => {
  assert.deepStrictEqual(checkRepo(ROOT), []);
  assert.match(readFileSync(`${ROOT}/.github/workflows/ci.yml`, 'utf8'), /run: node tools\/privacycheck\.mjs/);
});

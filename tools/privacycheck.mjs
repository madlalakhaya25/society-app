/* Copyright (c) 2026 Khaya Madlala. All rights reserved. */
/*
 * No member's details in the repo (2.105.0). Reads every text file git keeps, outside tests/ (their data is invented) and the vendored
 * libraries, and fails on:
 *   cellphone   a South African cellphone number
 *   id          an ID number (13 digits)
 *   email       an e-mail address
 *   money       a member's number on the same line as an amount, a hold or a debt
 *   record      any member, payment or proposal number in the handoff: the money worklist is never kept there
 *
 *   node tools/privacycheck.mjs            (the unit job of CI runs it on every pull request)
 *
 * Something that is only an example goes in tools/privacy-allow.txt, with why. What is found is never printed: this output is public
 * too. It says the file, the line and the kind, and a person looks there.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ALLOW = 'tools/privacy-allow.txt';
const HANDOFF = 'docs/handoff/HANDOFF.md';
const SKIP = [/^tests\//, /^web\/[a-z]+\/vendor\//, /^tools\/privacy-allow\.txt$/];

const CELL = /(?<![\w.-])(?:0|\+?27[ -]?)[6-8](?:[ -]?\d){8}(?!\d)/; // one space or dash anywhere between
const ID = /(?<![\w.-])(?:\d{13}|\d{6} \d{4} \d{3})(?!\d)/; // never a time inside a record's own name (crd-…-1701590400000)
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
const MEMBER = /\bBP-\d{4}\b/;
const MONEY = /\bon hold\b|\bowes?\b|\bowing\b|\bpaid twice\b|\bR ?\d/i;
const RECORD = /\b(?:BP|P|Q|M|F|PY|JF)-\d{3,}\b/;

/** Addresses of nobody: the reserved example names, a robot account of Google, and the commit address GitHub gives. */
const nobody = (mail) => /@(?:[a-z0-9-]+\.)*(?:example\.(?:com|org)|local|test)$|\.iam\.gserviceaccount\.com$|@users\.noreply\.github\.com$|^noreply@/i.test(mail);

/**
 * The allow-list: "file | text | why" takes that exact text out of the file's lines before they are read, so the rest of a line is still
 * checked. "* | text | why" is for every file. "file | emails 1 | why" lets that many address lines stand, without writing them again.
 */
export function readAllow(text) {
  return String(text || '').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#')).map((l) => {
    const [file, what, why] = l.split(' | ').map((x) => x.trim());
    if (!file || !what || !why) throw new Error(`${ALLOW}: a line needs "file | text | why".`);
    const n = /^emails (\d+)$/.exec(what);
    return n ? { file, emails: Number(n[1]) } : { file, text: what };
  });
}

/** What is wrong with one file: [{ line, kind }]. */
export function checkText(file, text, allow = []) {
  const mine = allow.filter((a) => a.file === '*' || a.file === file);
  let mails = mine.reduce((n, a) => n + (a.emails || 0), 0);
  const out = [];
  String(text).split('\n').forEach((raw, i) => {
    const l = mine.reduce((s, a) => (a.text ? s.split(a.text).join(' ') : s), raw);
    const hit = (kind) => out.push({ line: i + 1, kind });
    if (CELL.test(l)) hit('cellphone');
    if (ID.test(l)) hit('id');
    if ((l.match(EMAIL) || []).some((m) => !nobody(m)) && --mails < 0) hit('email');
    if (MEMBER.test(l) && MONEY.test(l)) hit('money');
    if (file === HANDOFF && RECORD.test(l)) hit('record');
  });
  return out;
}

/** Every text file git keeps that is checked, with its words. A file with a zero byte in it is a picture, a video or a PDF. */
export function filesToCheck(root) {
  const names = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8', maxBuffer: 1e8 }).split('\0').filter(Boolean);
  return names.filter((f) => !SKIP.some((s) => s.test(f))).flatMap((file) => {
    let b;
    try { b = readFileSync(`${root}/${file}`); } catch { return []; } // deleted here, not committed yet
    return b.subarray(0, 8000).includes(0) ? [] : [{ file, text: b.toString('utf8') }];
  });
}

export function checkRepo(root) {
  const allow = readAllow(readFileSync(`${root}/${ALLOW}`, 'utf8'));
  return filesToCheck(root).flatMap(({ file, text }) => checkText(file, text, allow).map((h) => ({ file, ...h })));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const found = checkRepo(fileURLToPath(new URL('..', import.meta.url)).replace(/\/$/, ''));
  for (const h of found) console.error(`${h.file}:${h.line}  ${h.kind}`);
  if (found.length) {
    console.error(`\n${found.length} to look at. Take a real person's detail out. Only an example? Add it to ${ALLOW}, with why.`);
    process.exit(1);
  }
  console.log('No member details found.');
}

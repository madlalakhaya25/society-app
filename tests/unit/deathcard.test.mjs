// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.127.1: an opened death request shows "View death certificate" first, outside any fold and once, and an approved or paid one "Make a death
// notice picture" beside it. The cards are drawn by the page's own file (todoitems.js) on a small page (minidom.mjs); only the server and the
// way between pages are stand-ins. All names and numbers are made up.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { miniPage } from './minidom.mjs';

const ADMIN = path.resolve(import.meta.dirname, '../../web/admin'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'deathcard-'));
test.after(() => { fs.rmSync(dir, { recursive: true, force: true }); });
miniPage();
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
globalThis.setInterval = () => 0; // nothing keeps this file running at its end
fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}');
for (const f of fs.readdirSync(ADMIN).filter((x) => x.endsWith('.js'))) fs.copyFileSync(path.join(ADMIN, f), path.join(dir, f));
/** A stand-in with every name the real file gives: the ones in own, and for the rest a function that does nothing. */
const standIn = (f, own = '') => {
  const src = fs.readFileSync(path.join(ADMIN, f), 'utf8'), names = new Set([...src.matchAll(/^export (?:async )?(?:function|const|let) (\w+)/gm)].map((m) => m[1]).concat([...src.matchAll(/^export \{([^}]*)\};/gm)].flatMap((m) => m[1].split(',').map((x) => x.trim()))));
  const has = new Set([...own.matchAll(/export const (\w+)/g)].map((m) => m[1]));
  fs.writeFileSync(path.join(dir, f), `${own}\n${[...names].filter((n) => n && !has.has(n)).map((n) => `export const ${n} = () => '';`).join('\n')}`);
};
standIn('backend.js', 'export const VERSION = "test"; export const admin = { onChange() {} }; export const db = {};');
standIn('popup.js', 'export const TWO_ADMIN = /a different admin must/i;');
standIn('app.js');
standIn('shell.js', "export const collectedNow = () => ({ n: 200, amount: 15000 }); export const kv = (rows) => '<div class=\"kv\">' + rows.map(([k, v]) => k + ': ' + v).join('; ') + '</div>';");
const at = (f) => import(pathToFileURL(path.join(dir, f)).href);
const { S } = await at('state.js'), { reqCard, doneReqCard } = await at('todoitems.js');
const admin = (role) => Object.assign(S, { me: { email: 'me@example.com', name: 'Me', role }, soc: { levy: 75, payout: 15000 }, tab: 'topay', line: {}, admins: null, callList: [], boost: null });

const X = (status, more = {}) => ({ no: 'C-0901', bp: 'BP-0042', member: 'Made Up', person: 'Test Person', relationship: 'Parent', role: 'dependant', dateOfDeath: '2026-11-24', claimant: 'Made Up', receivedAt: '2026-11-25T07:40:00Z', status, file: 'certs/c901.jpg', ...more });
const HELD = { nameHold: { list: 'Test Person', certSurname: 'PERSON', certNames: 'OTHER', result: 'mismatch', why: 'Name does not match.', diff: 'first' } };
const CERT = 'View death certificate', NOTICE = 'Make a death notice picture', times = (s, w) => s.split(w).length - 1;
/** What stands between the card's heading and the first thing after the two buttons. */
const top = (html) => html.slice(html.indexOf('</h2>') + 5, Math.min(...['<div class="kv"', '<details', '<div class="fin"'].map((w) => html.indexOf(w)).filter((n) => n >= 0)));
const OPEN = [['pending', X('pending')], ['disputed', X('disputed')], ['a name hold', X('pending', HELD)], ['approved', X('approved', { callId: 'L-0901' })], ['approved, in line', X('approved')]];

test('every open request: the certificate is under the heading, before any fold, once, and opens the same file', () => {
  admin('full');
  for (const [name, x] of OPEN) {
    const html = reqCard(x, 3);
    assert.strictEqual(times(html, CERT), 1, name); assert.match(top(html), /^\s*<div class="row certrow"><button class="btn alt" type="button" data-file="certs\/c901\.jpg">View death certificate</, name);
  }
});

test('the death notice picture: beside it once approved, once, by the number of the request; never before', () => {
  admin('full');
  for (const [name, x] of OPEN) {
    const html = reqCard(x, 3), on = x.status === 'approved';
    assert.strictEqual(times(html, NOTICE), on ? 1 : 0, name);
    if (on) assert.match(top(html), /View death certificate<\/button><button class="btn alt fin" type="button" data-notice="C-0901">/, name);
  }
});

test('a finished request: paid has both at the top, rejected only the certificate', () => {
  admin('full');
  const paid = doneReqCard(X('paid')), no = doneReqCard(X('rejected'));
  for (const html of [paid, no]) { assert.strictEqual(times(html, CERT), 1); assert.match(top(html), /View death certificate/); }
  assert.strictEqual(times(paid, NOTICE), 1); assert.match(top(paid), /data-notice="C-0901"/); assert.strictEqual(times(no, NOTICE), 0);
});

test('the certificates that were replaced stay with it, and a certificate that is gone leaves no empty row', () => {
  admin('full');
  const certFiles = [{ file: 'certs/old901.jpg', by: 'Admin Two', at: '2026-11-25T09:10:00Z', reason: 'Right one sent on WhatsApp' }];
  for (const st of ['pending', 'approved']) { const html = reqCard(X(st, { certFiles }), 0); assert.strictEqual(times(html, 'Open the old certificate'), 1); assert.match(top(html), /View death certificate[\s\S]*certhist[\s\S]*data-file="certs\/old901\.jpg"/, st); }
  assert.doesNotMatch(reqCard(X('pending', { file: '' }), 0), /certrow/);
});

test('who sees them is as before: a limited admin the certificate, only a full admin the picture (.fin)', () => {
  admin('helper');
  for (const html of [reqCard(X('approved', { callId: 'L-0901' }), 0), doneReqCard(X('paid'))]) {
    assert.match(top(html), /class="btn alt" type="button" data-file=/); assert.match(top(html), /class="btn alt fin" type="button" data-notice=/);
  }
  assert.match(fs.readFileSync(`${ADMIN}/style.css`, 'utf8'), /body:not\(\.role-full\) \.fin\{display:none!important\}/);
});

test('the picture finds its request by number, a paid one too, also after a refresh, and Back is Families to pay', () => {
  const app = fs.readFileSync(`${ADMIN}/app.js`, 'utf8'), src = /const noticeOf = ([^\n]+);\n/.exec(app)[1];
  const find = (open, done) => new Function('S', `return ${src}`)({ todo: open && { requests: open }, reqDone: done }); // eslint-disable-line no-new-func
  const a = X('approved'), p = X('paid', { no: 'C-0902' }), r = X('rejected', { no: 'C-0903' });
  assert.strictEqual(find([a], [p, r])('C-0901'), a); assert.strictEqual(find([a], [p, r])('C-0902'), p);
  assert.strictEqual(find([a], [p, r])('C-0903'), undefined, 'never for a rejected one'); assert.strictEqual(find(null, undefined)('C-0901'), undefined);
  assert.match(app, /if \(!noticeOf\(id\)\) await Promise\.all\(\[loadTodo\(\)\.catch\(\(\) => \{\}\), loadFinished\(\)\]\);/);
  assert.match(app, /noticeOf\(id\) \? deathNoticeView\(noticeOf\(id\)\) : stepBack\('topay'\)/);
  assert.match(fs.readFileSync(`${ADMIN}/pictures.js`, 'utf8'), /back\('topay', 'Families to pay'\)\}<h1>Death notice picture/);
});
